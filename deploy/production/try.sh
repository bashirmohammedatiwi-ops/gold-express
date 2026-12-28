#!/usr/bin/env bash
# يجرب الخادم الحقيقي كله على جهاز فارغ: تنصيب، ونسخ، وضياع الخادم، ورجوعه من النسخة وحدها، ورجوع إلى ساعة قبل خطأ.
# الصور الأربع تُبنى قبله، ومخزن النسخ هنا يفهم S3 مثل الحقيقي. لا يُشغَّل على خادم فيه التشغيل الحقيقي.
set -euo pipefail
cd "$(dirname "$0")"

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

! docker volume inspect dahab_db >/dev/null 2>&1 || fail "the real thing is installed here"
room=$(mktemp -d)
cp -r ../. "$room"
cd "$room/production"

# الصور مبنية، والمخزن وشهادته من هنا
cat >>../common.sh <<'SH'
build() { :; }
check_server() { :; }
compose() {
  docker compose --project-name "$PROJECT" --file compose.yml --file trial.yml --env-file .env "$@"
}
SH
cat >trial.yml <<'YML'
x-trust: &trust
  environment:
    PGBACKREST_REPO1_STORAGE_CA_FILE: /trial/cert.pem
    RCLONE_CA_CERT: /trial/cert.pem
  volumes: ["./cert:/trial:ro"]
services:
  db: *trust
  backup: *trust
networks:
  data: { name: dahab-trial, external: true }
YML
mkdir cert
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=store.test -addext subjectAltName=DNS:store.test \
  -keyout cert/key.pem -out cert/cert.pem 2>/dev/null
chmod 644 cert/key.pem
sed -e 's/^DASHBOARD=/&app.localhost/' -e 's/^MERCHANT=/&merchant.localhost/' -e 's/^COURIER=/&courier.localhost/' \
  -e 's/^BACKUP_ENDPOINT=/&store.test/' -e 's/^BACKUP_BUCKET=/&copies/' -e 's/^BACKUP_REGION=/&us-east-1/' \
  -e 's/^BACKUP_KEY_ID=/&trial/' -e 's/^BACKUP_KEY=/&trial-secret/' settings.example >.env

compose() {
  docker compose --project-name dahab --file compose.yml --file trial.yml --env-file .env "$@"
}
finish() {
  local result=$?
  ((result == 0)) || compose logs --tail 40 db pooler backup api-a tasks gateway >&2 || true
  compose down --volumes >/dev/null 2>&1 || true
  docker rm --force --volumes dahab-trial-store >/dev/null
  docker network rm dahab-trial >/dev/null
  rm -rf "$room"
  exit "$result"
}
trap finish EXIT

sql() {
  compose exec -T db psql --username postgres --dbname dahab --tuples-only --no-align --command "$1"
}
get() {
  curl --silent --insecure --max-time 10 --resolve "$1:443:127.0.0.1" "https://$1$2"
}
step() {
  echo "== $*"
}
is() {
  [[ $2 == "$3" ]] || fail "$1: expected $3, got $2"
  echo "ok: $1"
}

step "install"
docker network create dahab-trial >/dev/null
docker run --detach --name dahab-trial-store --network dahab-trial --network-alias store.test \
  --volume "$PWD/cert:/cert:ro" --volume /store --env ROOT_ACCESS_KEY=trial --env ROOT_SECRET_KEY=trial-secret \
  versity/versitygw --port :443 --cert /cert/cert.pem --key /cert/key.pem posix /store >/dev/null
docker exec dahab-trial-store mkdir -p /store/copies
./production.sh install
[[ $(get app.localhost /api/health) == *'"ok":true'* ]] || fail "the dashboard's server does not answer"
[[ $(get app.localhost /) == *'<html'* ]] || fail "the dashboard does not answer"
[[ $(get courier.localhost /api/health) == *'"ok":true'* ]] || fail "the courier's address does not answer"
is "only the gateway is open to the world" \
  "$(docker ps --filter label=com.docker.compose.project=dahab --format '{{.Ports}}' | grep -c '0.0.0.0')" 1

step "backup and its test"
./production.sh admin "Before" 07701234567
compose exec -T api-a sh -c 'mkdir -p /data/photos/ab && head -c 90000 /dev/urandom >/data/photos/ab/ab-photo && chmod 600 /data/photos/ab/ab-photo'
photo=$(compose exec -T api-a sha256sum /data/photos/ab/ab-photo)
./production.sh backup </dev/null
./production.sh restore-test </dev/null
# قرص جهاز التجربة ليس مما نجربه
is "alarms after both" "$(get app.localhost /api/health/alarms | sed 's/"disk_low"//')" '{"alarms":[]}'
docker exec dahab-trial-store sh -c '! grep -rlE "Before|7701234567" /store/copies' || fail "the copy is readable at the company that keeps it"

step "an update while the screens are asked"
(while [[ ! -e stop ]]; do get app.localhost /api/health | grep -q '"ok":true' || echo missed; sleep 0.1; done) >missed &
sed -i 's/^APP_NEWEST=.*/APP_NEWEST=2/' .env
./production.sh update
touch stop && wait $!
is "requests missed during the update" "$(grep -c missed missed || true)" 0
[[ $(get app.localhost /api/health) == *'"newest":2'* ]] || fail "the update did not take the new settings"

step "the server is lost, and a new one starts from the copy alone"
sql "update users set full_name = 'After the backup' where phone like '%7701234567'" >/dev/null
sleep 75
compose down --volumes >/dev/null 2>&1
./production.sh restore
is "a change made after the backup" "$(sql "select full_name from users limit 1")" "After the backup"
is "the photo" "$(compose exec -T api-a sha256sum /data/photos/ab/ab-photo)" "$photo"

step "back to the minute before a mistake"
./production.sh backup </dev/null
sleep 2
moment=$(date --utc '+%F %T+00')
sleep 2
sql "update users set full_name = 'Mistake'" >/dev/null
sleep 75
echo restore | ./production.sh restore "$moment"
is "the name before the mistake" "$(sql "select full_name from users limit 1")" "After the backup"
./production.sh backup </dev/null
echo "all passed"
