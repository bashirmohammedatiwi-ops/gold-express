#!/usr/bin/env bash
# يجرب النظام بجانب تطبيقات أخرى كما في BESIDE.md: تنصيب خلف nginx، ونسخ على الخادم نفسه، ورجوع إلى دقيقة قبل خطأ،
# ثم مخزن خارجي، وحذف، ورجوع على خادم فارغ له وحده. الصور الأربع تُبنى قبله. لا يُشغَّل على خادم فيه التشغيل الحقيقي.
set -euo pipefail
cd "$(dirname "$0")"

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

! docker volume inspect dahab_db >/dev/null 2>&1 || fail "the real thing is installed here"
room=$(mktemp -d)
cp -R ../. "$room"
cd "$room/production"

# الصور مبنية، والمخزن وشهادته من هنا
cat >>../common.sh <<'SH'
build() { :; }
check_room() { :; }
compose() {
  local trial=(--file trial.yml)
  [[ -n $beside ]] || trial+=(--file trial-alone.yml)
  docker compose --project-name "$PROJECT" --file compose.yml "${ALSO[@]}" "${trial[@]}" --env-file .env "$@"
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
cat >trial-alone.yml <<'YML'
services:
  gateway:
    ports: !override ["80", "443", "443/udp"]
YML
mkdir cert
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=store.test \
  -addext subjectAltName=DNS:store.test,IP:127.0.0.1 -keyout cert/key.pem -out cert/cert.pem 2>/dev/null
chmod 644 cert/key.pem

finish() {
  local result=$?
  ((result == 0)) || docker ps --all --filter label=com.docker.compose.project=dahab --format '{{.Names}}' |
    while read -r name; do echo "--- $name" && docker logs --tail 30 "$name" 2>&1; done >&2 || true
  docker ps --all --quiet --filter label=com.docker.compose.project=dahab | xargs --no-run-if-empty docker rm --force --volumes >/dev/null
  docker volume ls --quiet --filter label=com.docker.compose.project=dahab | xargs --no-run-if-empty docker volume rm >/dev/null
  docker network ls --quiet --filter label=com.docker.compose.project=dahab | xargs --no-run-if-empty docker network rm >/dev/null
  docker compose --project-name dahab-training --file other.yml down --volumes >/dev/null 2>&1 || true
  docker rm --force --volumes dahab-trial-store dahab-trial-nginx >/dev/null 2>&1 || true
  docker network rm dahab-trial >/dev/null
  rm -rf "$room"
  exit "$result"
}
trap finish EXIT

step() {
  echo "== $*"
}
is() {
  [[ $2 == "$3" ]] || fail "$1: expected $3, got $2"
  echo "ok: $1"
}
refuses() {
  local name=$1 words=$2
  shift 2
  ! "$@" >/dev/null 2>refused </dev/null || fail "$name was accepted"
  grep --quiet "$words" refused || fail "$name: $(cat refused)"
  echo "ok: refuses $name"
}
inside() {
  docker exec -i "dahab-$1-1" "${@:2}"
}
sql() {
  inside db psql --username postgres --dbname dahab --tuples-only --no-align --command "$1"
}
get() {
  curl --silent --cacert cert/cert.pem --max-time 15 "https://127.0.0.1:$1$2"
}
put() {
  sed -i "s#^$1=.*#$1=$2#" .env
}

docker network create dahab-trial >/dev/null
# ما يعمل على الخادم قبلنا: نسخة التدريب، وnginx
cat >other.yml <<'YML'
services:
  api:
    image: caddy:2-alpine
    command: caddy respond --listen :8088 "the other app"
    ports: ["127.0.0.1:8088:8088"]
    volumes: ["db:/data"]
volumes:
  db:
YML
docker compose --project-name dahab-training --file other.yml up --detach --wait >/dev/null 2>&1
others() {
  docker ps --all --filter label=com.docker.compose.project=dahab-training --quiet --no-trunc |
    xargs docker inspect --format '{{.Id}} {{.State.Status}} {{.State.StartedAt}}'
  docker volume ls --quiet --filter label=com.docker.compose.project=dahab-training
  docker network ls --quiet --filter label=com.docker.compose.project=dahab-training
}
before=$(others)

step "what it refuses before it touches anything"
cp settings.example .env
for pair in DASHBOARD:8443 MERCHANT:8444 COURIER:8445 PORTAL:8446; do put "${pair%:*}" "127.0.0.1:${pair#*:}"; done
put DASHBOARD app.example.com
refuses "a server of its own without an outside backup" "BACKUP_ENDPOINT is empty" ./production.sh install
put BESIDE 8088
put DASHBOARD 127.0.0.1:8444
refuses "two apps on one address" "different from the others" ./production.sh install
put DASHBOARD 127.0.0.1:8443
put BACKUP_BUCKET copies
refuses "half an outside store" "BACKUP_ENDPOINT is empty" ./production.sh install
put BACKUP_BUCKET ''
refuses "a taken port" "port 8088 is taken" ./production.sh install
! docker volume inspect dahab_db >/dev/null 2>&1 || fail "a refused install left something"

step "install behind nginx, with the lines of the guide"
put BESIDE 8090
./production.sh install | tee installed
grep --quiet "backups are on THIS server" installed || fail "the install does not say where the backups are"
# الملف الذي في الدليل نفسه، ويتبدل فيه الرقم والشهادة وحدهما
mkdir nginx
awk '/^```nginx dahab.conf/ { on = 1; next } /^```/ { on = 0 } on' BESIDE.md |
  sed -e 's#/etc/letsencrypt/live/[^/]*/fullchain.pem#/trial/cert.pem#' \
    -e 's#/etc/letsencrypt/live/[^/]*/privkey.pem#/trial/key.pem#' >nginx/dahab.conf
docker run --detach --name dahab-trial-nginx --network host --volume "$PWD/nginx:/etc/nginx/conf.d:ro" \
  --volume "$PWD/cert:/trial:ro" nginx:1-alpine >/dev/null
for ((i = 0; i < 20; i++)); do
  if get 8443 /api/health >/dev/null; then break; fi
  sleep 1
done
[[ $(get 8443 /api/health) == *'"ok":true'* ]] || fail "the dashboard's server does not answer"
[[ $(get 8443 /login) == *'<html'* ]] || fail "the dashboard does not open"
[[ $(get 8446 /login) == *'بوابة التاجر'* ]] || fail "the merchant portal does not open"
[[ $(get 8443 /portal/login) != *'بوابة التاجر'* ]] || fail "the portal opens under the staff's address"
for port in 8444 8445; do
  [[ $(get $port /) == *flutter* ]] || fail "the app on $port does not open"
  [[ $(get $port /api/health) == *'"ok":true'* ]] || fail "the app on $port does not reach the server"
done
is "the two apps are different" "$([[ $(get 8444 /) != "$(get 8445 /)" ]] && echo yes)" yes
is "an address that is not ours" \
  "$(curl --silent --output /dev/null --write-out '%{http_code}' http://127.0.0.1:8090/)" 421
is "what listens on the server" \
  "$(docker ps --filter label=com.docker.compose.project=dahab --format '{{.Ports}}' | grep -o '[0-9.]*:[0-9]*->[0-9]*')" \
  "127.0.0.1:8090->8080"
# من يكتب عنواناً مزيفاً لا يتجاوز حد المحاولات
curl --silent --output /dev/null --cacert cert/cert.pem --header 'X-Forwarded-For: 198.51.100.7' \
  --header 'Origin: https://127.0.0.1:8443' --json '{"phone":"07709999999","password":"not-a-password"}' https://127.0.0.1:8443/api/auth/login
is "failed sign-ins under the address the visitor wrote" \
  "$(sql "select count(*) from login_throttle where key like '%198.51.100.7%'")" 0
is "failed sign-ins counted" "$(sql "select count(*) > 0 from login_throttle")" t

step "the backup on the same server and its test"
./production.sh admin "Before" 07701234567 >/dev/null
inside api-a sh -c 'umask 077; for name in ab-1 ab-2 cd-3; do
  mkdir -p "/data/photos/${name%-*}" && head -c 90000 /dev/urandom >"/data/photos/${name%-*}/$name"; done'
on_disk() {
  inside api-a sh -c 'cat /data/photos/*/* | sha256sum'
}
photos=$(on_disk)
./production.sh backup </dev/null
./production.sh restore-test </dev/null
is "alarms after both" "$(get 8443 /api/health/alarms | sed 's/"disk_low"//')" '{"alarms":[]}'
inside backup sh -c '! grep -rlE "Before|7701234567" /copies' || fail "the copy is readable"
./production.sh status >shown
grep --quiet "backups are on THIS server" shown || fail "status does not say where the backups are"
grep --quiet "full backup" shown || fail "status does not show the backups"
refuses "a rehearsal of copies that never left" "never left the server" ./production.sh rehearse

step "an update while the screens are asked"
(while [[ ! -e stop ]]; do [[ $(get 8443 /api/health) == *'"ok":true'* ]] || echo missed; sleep 0.1; done) >missed &
put SIGN_IN_CODES off
./production.sh update
touch stop && wait $!
is "requests missed during the update" "$(grep -c missed missed || true)" 0
is "the new setting reached every server" \
  "$(for name in api-a api-b tasks; do inside $name printenv SIGN_IN_CODES; done | sort -u)" off

# يختار pgBackRest نسخة انتهت قبل ثانية الهدف حصراً
backup_and_mark() {
  ./production.sh backup </dev/null
  local finished
  finished=$(date +%s)
  while (($(date +%s) <= finished)); do sleep 0.1; done
  moment=$(TZ='<+03>-3' date '+%F %T')
  sleep 2
}

step "back to the minute before a mistake"
backup_and_mark
sql "update users set full_name = 'Mistake'" >/dev/null
inside api-a rm /data/photos/ab/ab-2
./production.sh backup </dev/null
sleep 130
echo restore | ./production.sh restore "$moment"
is "the name before the mistake" "$(sql "select full_name from users limit 1")" "Before"
is "the photo deleted after it" "$(on_disk)" "$photos"
[[ $(get 8443 /api/health) == *'"ok":true'* ]] || fail "it does not answer after going back"

step "stop and start"
./production.sh stop
is "ours that run after the stop" "$(docker ps --quiet --filter label=com.docker.compose.project=dahab | wc -l)" 0
./production.sh start
[[ $(get 8443 /api/health) == *'"ok":true'* ]] || fail "it does not answer after the start"

step "the database restarts alone"
docker restart dahab-db-1 >/dev/null
for ((i = 0; i < 30; i++)); do
  if [[ $(get 8443 /api/health) == *'"ok":true'* ]]; then break; fi
  sleep 1
done
is "the servers reach it again" "$(get 8443 /api/health | grep -c '"ok":true')" 1

step "the backups move to an outside store"
docker run --detach --name dahab-trial-store --network dahab-trial --network-alias store.test \
  --volume "$PWD/cert:/cert:ro" --volume /store --env ROOT_ACCESS_KEY=trial --env ROOT_SECRET_KEY=trial-secret \
  versity/versitygw --port :443 --cert /cert/cert.pem --key /cert/key.pem posix /store >/dev/null
docker exec dahab-trial-store mkdir -p /store/copies
put BACKUP_ENDPOINT store.test
put BACKUP_BUCKET copies
put BACKUP_REGION us-east-1
put BACKUP_KEY_ID trial
put BACKUP_KEY trial-secret
./production.sh update
./production.sh backup </dev/null
./production.sh restore-test </dev/null
is "photos in the store" "$(docker exec dahab-trial-store sh -c 'ls /store/copies/photos/now/* | grep -c "\-[123].bin$"')" 3
docker exec dahab-trial-store sh -c '! grep -rlE "Before|7701234567" /store/copies' || fail "the copy is readable at the company that keeps it"
./production.sh status >shown
! grep --quiet "backups are on THIS server" shown || fail "status still says the backups are here"

step "the trial ends here: stop, then remove"
sql "update users set full_name = 'After the backup'" >/dev/null
./production.sh stop
echo no | { ! ./production.sh remove >/dev/null 2>&1; } || fail "removed without its name"
docker volume inspect dahab_db >/dev/null 2>&1 || fail "a refused remove deleted the database"
echo dahab | ./production.sh remove
is "what it left" "$(docker ps --all --quiet --filter label=com.docker.compose.project=dahab && docker volume ls --quiet --filter label=com.docker.compose.project=dahab && docker network ls --quiet --filter label=com.docker.compose.project=dahab)" ""
is "the other app" "$(others)" "$before"
is "its answer" "$(curl --silent http://127.0.0.1:8088/)" "the other app"

step "an empty server of its own, from the store and .env alone"
mv .env.removed-* .env
put BESIDE ''
put DASHBOARD app.localhost
put PORTAL portal.localhost
put MERCHANT merchant.localhost
put COURIER courier.localhost
./production.sh rehearse >rehearsed
is "lines of the rehearsal that say it came back" \
  "$(grep -cE "^(the ledger balances: yes|photos: 3|rehearsal passed)" rehearsed)" 3
./production.sh restore
is "a change made after the last backup" "$(sql "select full_name from users limit 1")" "After the backup"
is "the photos" "$(on_disk)" "$photos"
https_port=$(docker port dahab-gateway-1 443/tcp | head -1)
[[ $(curl --silent --insecure --connect-to "app.localhost:443:127.0.0.1:${https_port##*:}" https://app.localhost/api/health) == *'"ok":true'* ]] ||
  fail "the new server does not answer"
refuses "removing a server of its own" "beside other apps" ./production.sh remove
echo "all passed"
