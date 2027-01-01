#!/usr/bin/env bash
# يجرب الخادم الحقيقي كله على جهاز فارغ: تنصيب، ونسخ، وضياع الخادم، ورجوعه من النسخة وحدها، ورجوع إلى ساعة قبل خطأ.
# الصور الأربع تُبنى قبله، ومخزن النسخ هنا يفهم S3 مثل الحقيقي. لا يُشغَّل على خادم فيه التشغيل الحقيقي.
set -euo pipefail
cd "$(dirname "$0")"
bash ./check-backup.sh

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

! docker volume inspect dahab_db >/dev/null 2>&1 || fail "the real thing is installed here"
# production.sh يحسبها، ونحن لا نبدأ القاعدة من هنا
export DB_BUFFERS=0 COPIES_TYPE=s3 DATABASE_COPIES=/database PHOTO_COPIES=store:copies/photos
room=$(mktemp -d)
cp -R ../. "$room"
cd "$room/production"

# الصور مبنية، والمخزن وشهادته من هنا
cat >>../common.sh <<'SH'
build() { :; }
check_room() { :; }
compose() {
  # افحص إعداد البوابة الفعلي لحظة استبدال كل نسخة، ولو لم يصادفها طلب في تلك اللحظة.
  if [[ ${CHECK_ROUTES:-} == yes && $1 == up && ${!#} == api-[ab] ]]; then
    compose exec -T gateway wget -qO- http://127.0.0.1:2019/config/apps/http/servers |
      grep -oE 'api-[ab]:4000' | sort -u >"before-${!#}"
  fi
  docker compose --project-name "$PROJECT" --file compose.yml "${ALSO[@]}" --file trial.yml --env-file .env "$@"
}
SH
cat >trial.yml <<'YML'
x-trust: &trust
  environment:
    PGBACKREST_REPO1_STORAGE_CA_FILE: /trial/cert.pem
    RCLONE_CA_CERT: /trial/cert.pem
  volumes: ["./cert:/trial:ro"]
x-app: &app
  environment: { NODE_EXTRA_CA_CERTS: /trial/cert.pem }
  volumes: ["./cert:/trial:ro"]
services:
  gateway:
    # المنافذ داخل البوابة كما هي، ويختار Docker لها منافذ شاغرة على جهاز الفحص.
    ports: !override ["80", "443", "443/udp"]
  db: *trust
  backup: *trust
  api-a: *app
  api-b: *app
  tasks: *app
networks:
  data: { name: dahab-trial, external: true }
YML
mkdir cert
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=store.test -addext subjectAltName=DNS:store.test \
  -keyout cert/key.pem -out cert/cert.pem 2>/dev/null
chmod 644 cert/key.pem
sed -e 's/^DASHBOARD=/&app.localhost/' -e 's/^PORTAL=/&portal.localhost/' -e 's/^MERCHANT=/&merchant.localhost/' -e 's/^COURIER=/&courier.localhost/' -e 's/^CARRIERS=/&carriers.localhost/' \
  -e 's/^BACKUP_ENDPOINT=/&store.test/' -e 's/^BACKUP_BUCKET=/&copies/' -e 's/^BACKUP_REGION=/&us-east-1/' \
  -e 's/^BACKUP_KEY_ID=/&trial/' -e 's/^BACKUP_KEY=/&trial-secret/' settings.example >.env

compose() {
  docker compose --project-name dahab --file compose.yml --file compose.alone.yml --file trial.yml --env-file .env "$@"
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
gateway_port() {
  local address
  address=$(compose port gateway 443)
  [[ ${address##*:} =~ ^[0-9]+$ ]] || fail "no HTTPS port for the gateway"
  https_port=${address##*:}
}
get() {
  curl --silent --insecure --max-time 10 --connect-to "$1:443:127.0.0.1:$https_port" "https://$1$2"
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
docker exec dahab-trial-store mkdir -p /store/copies /store/pictures
./production.sh install
gateway_port
[[ $(get app.localhost /api/health) == *'"ok":true'* ]] || fail "the dashboard's server does not answer"
[[ $(get app.localhost /) == *'<html'* ]] || fail "the dashboard does not answer"
[[ $(get portal.localhost /login) == *'بوابة التاجر'* ]] || fail "the merchant portal does not answer"
[[ $(get app.localhost /portal/login) != *'بوابة التاجر'* ]] || fail "the portal opens under the staff's name"
[[ $(get courier.localhost /api/health) == *'"ok":true'* ]] || fail "the courier's address does not answer"
is "only the gateway is open to the world" \
  "$(docker ps --filter label=com.docker.compose.project=dahab --format '{{.Ports}}' | grep -c '0.0.0.0')" 1

step "backup and its test"
./production.sh admin "Before" 07701234567 >/dev/null
compose exec -T api-a sh -c 'umask 077; for name in ab-1 ab-2 cd-3; do
  mkdir -p "/data/photos/${name%-*}" && head -c 90000 /dev/urandom >"/data/photos/${name%-*}/$name"; done'
on_disk() {
  compose exec -T api-a sh -c 'cat /data/photos/*/* | sha256sum'
}
photos=$(on_disk)
./production.sh backup </dev/null
./production.sh restore-test </dev/null
# قرص جهاز التجربة ليس مما نجربه
is "alarms after both" "$(get app.localhost /api/health/alarms | sed 's/"disk_low"//')" '{"alarms":[]}'
docker exec dahab-trial-store sh -c '! grep -rlE "Before|7701234567" /store/copies' || fail "the copy is readable at the company that keeps it"

step "an update while the screens are asked"
(while [[ ! -e stop ]]; do [[ $(get app.localhost /api/health) == *'"ok":true'* ]] || echo missed; sleep 0.1; done) >missed &
sed -i 's/^APP_NEWEST=.*/APP_NEWEST=2/' .env
CHECK_ROUTES=yes ./production.sh update
touch stop && wait $!
is "requests missed during the update" "$(grep -c missed missed || true)" 0
is "traffic before replacing api-a" "$(cat before-api-a)" api-b:4000
is "traffic before replacing api-b" "$(cat before-api-b)" api-a:4000
routes=$(compose exec -T gateway wget -qO- http://127.0.0.1:2019/config/apps/http/servers | grep -oE 'api-[ab]:4000' | sort -u)
is "both APIs after the update" "$routes" $'api-a:4000\napi-b:4000'
[[ $(get app.localhost /api/health) == *'"newest":2'* ]] || fail "the update did not take the new settings"

step "the server is lost, and a new one starts from the copy alone"
sql "update users set full_name = 'After the backup' where phone like '%7701234567'" >/dev/null
sleep 75
compose down --volumes >/dev/null 2>&1
in_store() {
  docker exec dahab-trial-store sh -c 'cd /store && find . -type f -exec sha256sum {} + | sort'
}
stored=$(in_store)
docker volume create --label com.docker.compose.project=dahab dahab_files >/dev/null
! ./production.sh rehearse >/dev/null 2>refused || fail "a rehearsal deleted the photos of a server that lost its database"
grep "error:" refused
docker volume rm dahab_files >/dev/null
./production.sh rehearse >rehearsed
is "lines of the rehearsal that say it came back" \
  "$(grep -cE "^(the ledger balances: yes|photos: 3|rehearsal passed)" rehearsed)" 3
is "what a rehearsal wrote to the copies" "$(in_store)" "$stored"
! docker volume inspect dahab_db >/dev/null 2>&1 || fail "the rehearsal left its database"
is "builders left by all the builds" "$(docker ps --all --quiet --filter name=dahab-builder | wc -l)" 0
./production.sh restore
gateway_port
is "a change made after the backup" "$(sql "select full_name from users limit 1")" "After the backup"
is "the photos" "$(on_disk)" "$photos"
compose exec -T api-a mkdir -p /data/files/new || fail "the server cannot write on its new disk"

step "times that cannot be reached stop nothing"
for time in "2099-01-01 10:00" "2001-01-01 10:00" "yesterdayish"; do
  ! ./production.sh restore "$time" </dev/null 2>refused || fail "$time was accepted"
  grep "error:" refused
done
[[ $(get app.localhost /api/health) == *'"ok":true'* ]] || fail "a wrong time stopped the system"

step "photos that vanish from the server stay in the copy"
compose exec -T api-a mv /data/photos /data/away
compose exec -T api-a mkdir /data/photos
! ./production.sh backup </dev/null 2>refused || fail "the copy followed an empty folder"
grep "error:" refused
is "backup failure keeps the last success" "$(sql "select ok_at is not null and failing_since > ok_at from system_signs where key = 'backup'")" t
compose exec -T api-a sh -c 'rmdir /data/photos && mv /data/away /data/photos'

# يختار pgBackRest نسخة انتهت قبل ثانية الهدف حصراً. بعد الاستعادة قد تكون
# النسخة الأسبق في مسار زمني قديم، فننتظر عبور ثانية انتهاء النسخة الجديدة.
backup_and_mark() {
  ./production.sh backup </dev/null
  local finished
  finished=$(date +%s)
  while (( $(date +%s) <= finished )); do sleep 0.1; done
  moment=$(TZ='<+03>-3' date '+%F %T')
  sleep 2
}

step "back to the minute before a mistake"
backup_and_mark
is "next success clears the failure" "$(sql "select failing_since is null from system_signs where key = 'backup'")" t
sql "update users set full_name = 'Mistake'" >/dev/null
compose exec -T api-a rm /data/photos/ab/ab-2
./production.sh backup </dev/null
sleep 130
echo restore | ./production.sh restore "$moment"
is "the name before the mistake" "$(sql "select full_name from users limit 1")" "After the backup"
is "the photo deleted after it" "$(on_disk)" "$photos"
backup_and_mark
compose exec -T api-a rm /data/photos/ab/ab-1
left=$(on_disk)
./production.sh backup </dev/null

step "photos move from the disk to a bucket"
sed -i -e 's#^BUCKET_URL=.*#BUCKET_URL=https://store.test/pictures#' -e 's/^BUCKET_REGION=.*/BUCKET_REGION=us-east-1/' \
  -e 's/^BUCKET_KEY_ID=.*/BUCKET_KEY_ID=trial/' -e 's/^BUCKET_KEY=.*/BUCKET_KEY=trial-secret/' .env
./production.sh update
is "photos in the bucket" "$(docker exec dahab-trial-store sh -c 'cat /store/pictures/photos/* | sha256sum')" "$left"
is "photos left on the disk" "$(compose exec -T api-a sh -c 'ls -d /data/photos 2>/dev/null | wc -l')" 0
read_one="import('./src/lib/file-store.ts').then(async ({ createStores }) =>
  console.log((await createStores(process.env).photos.read('cd-3')).length))"
is "the server reads an old photo from the bucket" "$(compose exec -T api-a node -e "$read_one")" 90000
./production.sh backup </dev/null
is "photos in the copy" "$(docker exec dahab-trial-store sh -c 'ls /store/copies/photos/now | grep -c "\-[123].bin$"')" 2
./production.sh restore-test </dev/null

step "a photo deleted before the move comes back where the server reads it"
sleep 130
echo restore | ./production.sh restore "$moment"
is "photos in the bucket" "$(docker exec dahab-trial-store sh -c 'cat /store/pictures/photos/* | sha256sum')" "$photos"
echo "all passed"
