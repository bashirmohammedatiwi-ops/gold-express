#!/usr/bin/env bash
# نسخة التدريب على خادم فيه تطبيقات أخرى. الشرح في README.md بجانبه.
# لا يفتح 80 ولا 443، ولا يلمس حاوية ولا قاعدة ولا ملفاً ليس اسمه dahab-training.
set -euo pipefail
cd "$(dirname "$0")"

readonly PROJECT=dahab-training
readonly SETTINGS=(DASHBOARD PORTAL CARRIERS MERCHANT COURIER PORT OWNER_PASSWORD APP_PASSWORD SECRETS_KEY TRAINING_PASSWORD)

# ما في جلسة صاحب الخادم يغلب ملفاتنا عند Docker: مشروع آخر، أو منفذ غير الذي في .env
unset "${!COMPOSE_@}" "${SETTINGS[@]}"

source ../common.sh

installed() {
  [[ -f .env ]] || fail "not installed here yet. Start with: ./training.sh install"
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
  local name dashboard=${1:-} merchant=${2:-} courier=${3:-} portal=${4:-} port=${5:-8088}
  [[ -n $portal ]] ||
    fail "usage: ./training.sh install <dashboard address> <merchant address> <courier address> <merchant portal address> [port]"
  for name in "$dashboard" "$merchant" "$courier" "$portal"; do
    check_address "$name"
  done
  [[ -z $(printf '%s\n' "$dashboard" "$merchant" "$courier" "$portal" | sort | uniq --repeated) ]] ||
    fail "each of the four needs an address of its own"
  if [[ ! $port =~ ^[0-9]+$ ]] || ((port < 1024 || port > 65535)); then fail "$port is not a free port"; fi
  [[ ! -f .env ]] || fail "already installed, or stopped halfway. Use: ./training.sh update"
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    fail "port $port is taken. Give another one after the four addresses"
  fi
  check_server
  (
    umask 077
    cat >.env <<SETTINGS
DASHBOARD=$dashboard
PORTAL=$portal
MERCHANT=$merchant
COURIER=$courier
PORT=$port
OWNER_PASSWORD=$(random 24)
APP_PASSWORD=$(random 24)
SECRETS_KEY=$(openssl rand -base64 32)
TRAINING_PASSWORD=train-$(random 5)
SETTINGS
  )
  build api web gateway
  reset
  start
  cat <<DONE

Running inside this server at http://127.0.0.1:$port
Next: point your web server at it, as README.md shows.

  Dashboard         https://$dashboard
  Merchant portal   https://$portal
  Merchant app      https://$merchant
  Courier app       https://$courier
  Password of every training account: $(value TRAINING_PASSWORD)
DONE
}

update() {
  installed
  check_server
  build api web gateway
  reset
  start
  drop_images --filter dangling=true
  echo "updated, and the training data is new"
}

status() {
  installed
  compose ps --all
  local running
  mapfile -t running < <(compose ps --quiet)
  # بلا أسماء يعرض Docker حاويات غيرنا
  ((${#running[@]} == 0)) || docker stats --no-stream "${running[@]}"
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
  status) status ;;
  remove) remove ;;
  *) fail "usage: ./training.sh install | update | reset | password | status | remove" ;;
esac
