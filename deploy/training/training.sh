#!/usr/bin/env bash
# نسخة التدريب على خادم فيه تطبيقات أخرى. الشرح في README.md بجانبه.
# لا يفتح 80 ولا 443، ولا يلمس حاوية ولا قاعدة ولا ملفاً ليس اسمه dahab-training.
set -euo pipefail
cd "$(dirname "$0")"

readonly BUILDER=dahab-training-builder
readonly PROJECT=dahab-training
readonly SETTINGS=(DASHBOARD MERCHANT COURIER PORT OWNER_PASSWORD APP_PASSWORD SECRETS_KEY TRAINING_PASSWORD)

# ما في جلسة صاحب الخادم يغلب ملفاتنا عند Docker: مشروع آخر، أو منفذ غير الذي في .env
unset "${!COMPOSE_@}" "${SETTINGS[@]}"

fail() {
  echo "error: $*" >&2
  exit 1
}

installed() {
  [[ -f .env ]] || fail "not installed here yet. Start with: ./training.sh install"
}

value() {
  sed --quiet "s/^$1=//p" .env
}

random() {
  openssl rand -hex "$1"
}

# كل أمر يسمي مشروعه وملفيه، فلا يصل مشروعاً غيره
compose() {
  docker compose --project-name "$PROJECT" --file compose.yml --env-file .env "$@"
}

check_server() {
  [[ $(uname -m) == x86_64 ]] || fail "this package is built for x86_64 servers only"
  command -v openssl >/dev/null || fail "openssl is missing"
  docker info >/dev/null 2>&1 || fail "docker is not running, or this account may not use it"
  docker compose version >/dev/null 2>&1 || fail "docker compose is missing"
  docker buildx version >/dev/null 2>&1 || fail "docker buildx is missing"
  local memory disk
  memory=$(awk '/^MemAvailable/ { print int($2 / 1024) }' /proc/meminfo)
  disk=$(df --output=avail --block-size=1M "$(docker info --format '{{.DockerRootDir}}')" | tail -1)
  ((memory >= 4500)) || fail "building needs 4.5 GB of free memory, and only $memory MB is free"
  ((disk >= 17000)) || fail "building needs 17 GB of free disk, and only $disk MB is free"
}

# معالجان على الأكثر، ويبقى للتطبيقات الأخرى واحد على الأقل. والخادم ذو المعالج الواحد نعطي نصفه
build_quota() {
  local spare=$(($(nproc) - 1))
  ((spare > 0)) || { echo 50000 && return; }
  echo $(((spare < 2 ? spare : 2) * 100000))
}

# البناء في حاوية وحدها بحد للذاكرة والمعالج، ودورها بعد غيرها إذا ازدحم الخادم، فلا يبطئ التطبيقات الأخرى. تزول بعده ومعها ما خزنته
# وتوضع بجانب باقي الحاويات: buildx يضعها في مجموعة لها حصة كاملة فتضيع حصتها الصغيرة
build() {
  trap 'docker buildx rm --force "$BUILDER" >/dev/null 2>&1 || true' EXIT
  docker buildx inspect "$BUILDER" >/dev/null 2>&1 || docker buildx create --name "$BUILDER" \
    --driver docker-container \
    --driver-opt memory=4g --driver-opt cpu-shares=256 --driver-opt cgroup-parent=/docker \
    --driver-opt cpu-period=100000 --driver-opt "cpu-quota=$(build_quota)" \
    --buildkitd-flags "--oci-max-parallelism 1" >/dev/null
  compose build --builder "$BUILDER"
}

start() {
  compose up --detach --wait --wait-timeout 180
  curl --fail --silent --show-error --header "Host: $(value DASHBOARD)" \
    "http://127.0.0.1:$(value PORT)/api/health" >/dev/null
}

# المتصفح يحذف 443 من العنوان، فلا يطابق عنواناً كُتب معه
check_address() {
  [[ $1 =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+(:([1-9][0-9]{0,4}))?$ ]] ||
    fail "$1 is not an address like training.example.com or 203.0.113.5:8443"
  local port=${BASH_REMATCH[3]:-8443}
  ((port != 443)) || fail "write $1 without :443, or give it another port"
  ((port <= 65535)) || fail "$port is not a port"
}

install() {
  local name dashboard=${1:-} merchant=${2:-} courier=${3:-} port=${4:-8088}
  [[ -n $courier ]] ||
    fail "usage: ./training.sh install <dashboard address> <merchant address> <courier address> [port]"
  for name in "$dashboard" "$merchant" "$courier"; do
    check_address "$name"
  done
  [[ $dashboard != "$merchant" && $dashboard != "$courier" && $merchant != "$courier" ]] ||
    fail "each of the three needs an address of its own"
  [[ $port =~ ^[0-9]+$ ]] && ((port >= 1024 && port <= 65535)) || fail "$port is not a free port"
  [[ ! -f .env ]] || fail "already installed, or stopped halfway. Use: ./training.sh update"
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    fail "port $port is taken. Give another one after the three addresses"
  fi
  check_server
  (
    umask 077
    cat >.env <<SETTINGS
DASHBOARD=$dashboard
MERCHANT=$merchant
COURIER=$courier
PORT=$port
OWNER_PASSWORD=$(random 24)
APP_PASSWORD=$(random 24)
SECRETS_KEY=$(openssl rand -base64 32)
TRAINING_PASSWORD=train-$(random 5)
SETTINGS
  )
  build
  reset
  start
  cat <<DONE

Running inside this server at http://127.0.0.1:$port
Next: point your web server at it, as README.md shows.

  Dashboard      https://$dashboard
  Merchant app   https://$merchant
  Courier app    https://$courier
  Password of every training account: $(value TRAINING_PASSWORD)
DONE
}

# بوسم المشروع الذي يضعه Compose. أمر Docker العام للتنظيف يحذف صور غيرنا
drop_images() {
  local ids
  mapfile -t ids < <(
    docker image ls --quiet --no-trunc --filter "label=com.docker.compose.project=$PROJECT" "$@" |
      sort --unique
  )
  ((${#ids[@]} == 0)) || docker image rm "${ids[@]}" >/dev/null || true
}

update() {
  installed
  check_server
  build
  reset
  start
  drop_images --filter dangling=true
  echo "updated, and the training data is new"
}

reset() {
  compose run --rm api node src/cli/reset-training.ts
}

remove() {
  installed
  echo "This deletes the training copy: its containers, database, photos and images."
  read -r -p "Type dahab-training to go on: " answer
  [[ $answer == "$PROJECT" ]] || fail "nothing was deleted"
  compose down --volumes
  drop_images
  rm .env
  echo "removed. Now take its lines out of your web server, then delete this folder"
}

case ${1:-} in
  install) install "${@:2}" ;;
  update) update ;;
  reset) installed && reset ;;
  password) installed && value TRAINING_PASSWORD ;;
  status) installed && compose ps --all && docker stats --no-stream $(compose ps --quiet) ;;
  remove) remove ;;
  *) fail "usage: ./training.sh install | update | reset | password | status | remove" ;;
esac
