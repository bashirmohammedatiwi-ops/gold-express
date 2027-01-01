#!/usr/bin/env bash
# الخادم الحقيقي. على خادم له وحده: README.md. وبجانب تطبيقات أخرى، بسطر BESIDE في .env: BESIDE.md.
set -euo pipefail
cd "$(dirname "$0")"

readonly PROJECT=dahab
readonly ADDRESSES=(DASHBOARD PORTAL MERCHANT COURIER)
readonly STORE=(BACKUP_ENDPOINT BACKUP_BUCKET BACKUP_REGION BACKUP_KEY_ID BACKUP_KEY)
readonly MADE=(OWNER_PASSWORD APP_PASSWORD SECRETS_KEY BACKUP_PASSWORD)

# ما في جلسة صاحب الخادم يغلب .env عند Docker
unset ARCHIVING BESIDE SIGN_IN_CODES "${!COMPOSE_@}" "${ADDRESSES[@]}" "${STORE[@]}" CARRIERS "${MADE[@]}" SECRETS_KEY_OLD "${!ASSISTANT@}" "${!BUCKET_@}" "${!MESSAGES@}" "${!PUSH@}" "${!APP_@}"

source ../common.sh

# المنفذ الذي يصل إليه خادم الويب الموجود. فارغ يعني خادماً لنا وحدنا
beside=
[[ ! -f .env ]] || beside=$(value BESIDE)
# تبقى النسخ على هذا الخادم حتى يُكتب مخزن خارجي. لا يُقبل إلا بجانب تطبيقات أخرى، وcheck_settings يفحصه
copies_here=
[[ -z $beside || -n $(value BACKUP_ENDPOINT) ]] || copies_here=yes
if [[ -n $copies_here ]]; then
  export COPIES_TYPE=posix DATABASE_COPIES=/copies/database PHOTO_COPIES=/copies/photos
else
  export COPIES_TYPE=s3 DATABASE_COPIES=/database PHOTO_COPIES
  PHOTO_COPIES=store:$([[ ! -f .env ]] || value BACKUP_BUCKET)/photos
fi
readonly SAME_SERVER="The backups are on THIS server. They undo a mistake, but if the server or its disk is lost they are lost with it.
For a copy that survives that, fill BACKUP_* in .env, then: ./production.sh update"

if [[ -n $beside ]]; then
  ALSO=(--file compose.beside.yml)
  # الذاكرة لتطبيقات أخرى أيضاً. ضمن حد القاعدة في compose.beside.yml
  DB_BUFFERS=256MB
  BUILD_MEMORY=3
else
  ALSO=(--file compose.alone.yml)
  # ربع ذاكرة هذا الخادم، فالسيرفرات والواجهة معها عليه. يُحسب كل مرة، فـ.env قد يأتي من خادم أكبر.
  # مقرب إلى 256، فتحديث النواة يغيّر المجموع قليلاً، وكل تغيير هنا يعيد إنشاء القاعدة أثناء update
  DB_BUFFERS=$(awk '/^MemTotal/ { print int($2 / 4096 / 256) * 256 }' /proc/meminfo)MB
fi
export DB_BUFFERS

# كل بناء يعطي صورة جديدة ولو لم يتغير شيء، وصورة جديدة تعني إعادة حاويتها: القاعدة تقف ثوانٍ وتبرد ذاكرتها،
# والبوابة تنقطع. فلا تُبنى صورة إلا إذا تغيّر ما يدخل فيها من git. وupdate all يبنيها كلها ليصل تحديث أمان ما تحتها
readonly FOR_ALL=(.dockerignore deploy/Dockerfile)
readonly FOR_NODE=("${FOR_ALL[@]}" package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json packages/shared
  apps/api/package.json apps/web/package.json)
API_INPUTS='' WEB_INPUTS='' GATEWAY_INPUTS='' DB_INPUTS=''
export API_INPUTS WEB_INPUTS GATEWAY_INPUTS DB_INPUTS

# تعديل لم يُحفظ في git، أو مجلد بلا git، يعني أنها تغيرت
inputs_of() {
  local known
  if [[ -z $(git -C ../.. status --porcelain -- "$@" 2>&1) ]] &&
    known=$(git -C ../.. rev-parse "${@/#/HEAD:}" 2>/dev/null); then
    sha256sum <<<"$known" | cut --characters=1-16
  else
    date +%s%N
  fi
}

is_built() {
  [[ $(docker image inspect --format '{{index .Config.Labels "dahab.inputs"}}' "$1" 2>/dev/null) == "$2" ]]
}

build_needed() {
  API_INPUTS=$(inputs_of "${FOR_NODE[@]}" apps/api/migrations apps/api/src integrations/woocommerce/dahab-express)
  WEB_INPUTS=$(inputs_of "${FOR_NODE[@]}" apps/web/next.config.ts apps/web/postcss.config.mjs \
    apps/web/tsconfig.json apps/web/src apps/web/public)
  GATEWAY_INPUTS=$(inputs_of "${FOR_ALL[@]}" mobile)
  DB_INPUTS=$(inputs_of "${FOR_ALL[@]}" deploy/production/db)
  local services=()
  if [[ ${1:-} == all ]] || ! is_built dahab-api "$API_INPUTS"; then services+=(api-a); fi
  if [[ ${1:-} == all ]] || ! is_built dahab-web "$WEB_INPUTS"; then services+=(web); fi
  if [[ ${1:-} == all ]] || ! is_built dahab-gateway "$GATEWAY_INPUTS"; then services+=(gateway); fi
  if [[ ${1:-} == all ]] || ! is_built dahab-db "$DB_INPUTS"; then services+=(db); fi
  echo "building: ${services[*]:-nothing, no file changed}"
  ((${#services[@]} > 0)) || return 0
  # بعد أن عُرف أن هناك بناءً: استرجاع مستعجل على قرص ضيق لا يقف لأجل بناء لا يحتاجه
  check_room
  build "${services[@]}"
}

check_settings() {
  [[ -f .env ]] || fail "copy settings.example to .env and fill it in first"
  chmod 600 .env
  local name needed=("${ADDRESSES[@]}") addresses=()
  # سطر واحد منها يعني مخزناً خارجياً نقص منه شيء، لا نسخاً تبقى هنا
  for name in "${STORE[@]}"; do
    [[ -n $beside && -z $(store_lines) ]] || needed+=("$name")
  done
  for name in "${needed[@]}"; do
    [[ -n $(value "$name") ]] || fail "$name is empty in .env"
  done
  for name in "${ADDRESSES[@]}" CARRIERS; do
    [[ -n $(value "$name") ]] || continue
    addresses+=("$(value "$name")")
    [[ -n $beside || $(value "$name") =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+$ ]] ||
      fail "$name must be a name alone, like app.example.com"
    check_address "$(value "$name")"
  done
  check_unique "${addresses[@]}"
}

store_lines() {
  local name
  for name in "${STORE[@]}"; do value "$name"; done
}

installed() {
  check_settings
  local name
  for name in "${MADE[@]}"; do
    [[ -n $(value "$name") ]] || fail "$name is missing from .env. Start with: ./production.sh install"
  done
}

# بإعدادات .env الآن، لا بما بدأت به الحاوية العاملة
in_backup() {
  compose run --rm --no-deps backup "$@" </dev/null
}

has_database() {
  docker volume inspect "${PROJECT}_db" >/dev/null 2>&1
}

# ما كُتب من قبل لا يتغير: كلمة نسخ جديدة تقفل النسخ القديمة إلى الأبد
make_secrets() {
  add OWNER_PASSWORD "$(random 24)"
  add APP_PASSWORD "$(random 24)"
  add SECRETS_KEY "$(openssl rand -base64 32)"
  add BACKUP_PASSWORD "$(random 32)"
}

add() {
  [[ -n $(value "$1") ]] || printf '%s=%s\n' "$1" "$2" >>.env
}

migrate() {
  compose up --detach --wait db pooler
  # الترحيل يقفل على الجلسة، فيصل القاعدة مباشرة لا عبر PgBouncer. والكلمة من البيئة، فلا يراها من يعرض البرامج العاملة
  MIGRATION_DATABASE_URL="postgres://postgres:$(value OWNER_PASSWORD)@db:5432/dahab" \
    compose run --rm --no-deps --env MIGRATION_DATABASE_URL tasks node src/cli/migrate.ts
}

up_one() {
  compose up --detach --wait --wait-timeout 180 --no-deps "$1"
}

api_ready() {
  compose exec -T gateway wget -q -T 3 -O /dev/null "http://$1:4000/api/health"
}

# بين فحصين قد يستقبل الخادم طلباً وهو يُغلق. حوّل الطلبات قبل إيقافه، حتى طلبات الكتابة التي لا يجوز تكرارها.
serve_from() {
  compose exec -T -e "API_SERVERS=$1:4000" gateway caddy reload --config /etc/caddy/Caddyfile
}

start_apis() (
  local gateway first second
  gateway=$(compose ps --status running --quiet gateway)
  if [[ -n $gateway ]] && api_ready api-b; then
    first=api-a
    second=api-b
  elif [[ -n $gateway ]] && api_ready api-a; then
    first=api-b
    second=api-a
  else
    # التنصيب والاستعادة من الصفر، أو لا توجد نسخة سليمة بعد.
    up_one api-a
    up_one api-b
    return
  fi
  serve_from "$second"
  # حتى لو فشل التحديث، لا تبقَ البوابة مربوطة بنسخة واحدة.
  trap 'compose exec -T gateway caddy reload --config /etc/caddy/Caddyfile' EXIT
  up_one "$first"
  api_ready "$first"
  serve_from "$first"
  up_one "$second"
)

start() {
  start_apis
  up_one tasks
  up_one web
  # وحدها: مع غيرها تبقى مغلقة حتى يقف أبطأ حاوية معها، عشر ثوانٍ
  up_one gateway
  compose up --detach --wait --wait-timeout 180
  # ملف Caddy يُقرأ من جديد بلا قطع
  compose exec gateway caddy reload --config /etc/caddy/Caddyfile 2>/dev/null
}

install() {
  check_settings
  if has_database; then fail "already installed. Use: ./production.sh update"; fi
  [[ -z $beside ]] || check_port "$beside" "Write another one after BESIDE= in .env"
  check_server
  make_secrets
  build_needed all
  migrate
  start
  echo
  if [[ -n $beside ]]; then
    echo "Running inside this server at http://127.0.0.1:$beside. Point your web server at it, as BESIDE.md shows:"
  else
    echo "Running at:"
  fi
  cat <<DONE
  Dashboard         https://$(value DASHBOARD)
  Merchant portal   https://$(value PORTAL)
  Merchant app      https://$(value MERCHANT)
  Courier app       https://$(value COURIER)
Now, in this order:
  1. Copy .env to a password manager. Without it no backup can ever be opened.
  2. ./production.sh admin "full name" 07701234567
  3. ./production.sh backup && ./production.sh restore-test
  4. Point the outside monitor at https://$(value DASHBOARD)/api/health/alarms
DONE
  where_copies
}

where_copies() {
  [[ -z $copies_here ]] || printf '\n%s\n' "$SAME_SERVER"
}

update() {
  installed
  [[ -z ${1:-} || $1 == all ]] || fail "usage: ./production.sh update [all]"
  check_docker
  build_needed "${1:-}"
  local before
  before=$(TZ='<+03>-3' date '+%F %T%:::z')
  migrate
  # لا تعمل شيئاً إلا في أول تحديث بعد كتابة BUCKET_URL
  in_backup move-photos
  start
  in_backup move-photos finish
  drop_images --filter dangling=true
  echo "updated. The minute before it: ./production.sh restore '$before'"
  compose exec -T backup backup.sh has-copy ||
    echo "The place written in .env holds no backup yet. The first one starts by itself now. To wait for it: ./production.sh backup"
}

restore() {
  installed
  check_docker
  build_needed
  local at=
  [[ -z ${1:-} ]] || at=$(in_backup check-time "$1")
  if has_database; then
    echo "This replaces the database on this server with the copy${at:+ of $at}. What came after it is lost."
    read -r -p "Type restore to go on: " answer
    [[ $answer == restore ]] || fail "nothing was changed"
  fi
  compose down
  in_backup restore "$at"
  # التطبيق قد يكون أحدث من النسخة
  migrate || fail "the restored database did not start. The copy may end before that time: ./production.sh restore"
  start
  echo "restored. Take a new copy now: ./production.sh backup"
}

# تجربة الرجوع على خادم مستعار والحقيقي يعمل. restore هنا يجعلهما اثنين على مخزن نسخ واحد: يرسل الثاني سجله ونسخه
# فوق نسخ الأول، وتخرج رسائله إلى الناس. فهنا لا أرشيف ولا مهام ولا بوابة ولا مخزن صور، وكل شيء يُحذف في آخرها.
# فلا تبدأ إذا بقي أي قرص لنا، لا القاعدة وحدها: خادم ضاعت قاعدته عليه صور اليوم، وليست في النسخة
rehearse() {
  installed
  [[ -z $copies_here ]] || fail "the backups never left the server they came from, so no other server can read them. Use: ./production.sh restore-test"
  local kept
  kept=$(docker volume ls --quiet --filter "label=com.docker.compose.project=$PROJECT")
  [[ -z $kept ]] || fail "this server already holds ${kept//$'\n'/, }. Rehearse on an empty server, never on the real one"
  check_docker
  build_needed
  export ARCHIVING=off BUCKET_URL='' MESSAGES=off PUSH=off ASSISTANT=off
  trap 'compose down --volumes' EXIT
  local began=$SECONDS
  in_backup restore
  migrate
  compose run --rm --no-deps tasks node src/cli/check-restored.ts
  compose run --rm --no-deps tasks sh -c 'echo "photos: $(find /data/photos -type f 2>/dev/null | wc -l)"'
  echo "rehearsal passed in $((SECONDS - began))s without the build. Everything here is deleted now, .env is yours to delete"
}

status() {
  installed
  compose ps --all
  local running
  mapfile -t running < <(compose ps --quiet)
  ((${#running[@]} == 0)) || docker stats --no-stream "${running[@]}"
  where_copies
  [[ -z $(compose ps --status running --quiet backup) ]] ||
    compose exec -T backup gosu postgres pgbackrest --stanza=dahab info
}

# القرص والنسخ لا يُلمسان. وتبقى واقفة ولو أعاد الخادم تشغيل نفسه
stop() {
  installed
  compose stop
  echo "stopped, and everything is kept. To run it again: ./production.sh start"
}

start_again() {
  installed
  compose up --detach --wait db pooler
  start
}

# لتجربة انتهت بجانب تطبيقات أخرى. على خادم لنا وحدنا لا معنى له إلا الخطأ
remove() {
  installed
  [[ -n $beside ]] || fail "this only removes a copy that runs beside other apps"
  echo "This deletes project $PROJECT: its containers, its database, its photos${copies_here:+, its backups} and its images. They do not come back."
  read -r -p "Type $PROJECT to go on: " answer
  [[ $answer == "$PROJECT" ]] || fail "nothing was deleted"
  compose down --volumes
  drop_images
  # فيه كلمة النسخ التي خرجت من الخادم
  mv .env ".env.removed-$(date +%F-%H%M%S)"
  echo "removed. .env is kept beside this script under the name .env.removed-*. Now take its file out of your web server"
}

case ${1:-} in
  install) install ;;
  update) update "${2:-}" ;;
  admin) installed && compose run --rm --no-deps tasks node src/cli/create-admin.ts "${@:2}" ;;
  backup) installed && compose exec backup backup.sh save "${2:-}" ;;
  restore-test) installed && compose exec backup backup.sh restore-test ;;
  restore) restore "${2:-}" ;;
  rehearse) rehearse ;;
  status) status ;;
  stop) stop ;;
  start) start_again ;;
  remove) remove ;;
  *) fail "usage: ./production.sh install | update [all] | admin | backup [accept-removed] | restore-test | restore [time] | rehearse | status | stop | start | remove" ;;
esac
