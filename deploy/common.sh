# ما يشترك به training.sh وproduction.sh. كل منهما يكتب PROJECT قبله
# shellcheck shell=bash
readonly BUILDER=$PROJECT-builder

fail() {
  echo "error: $*" >&2
  exit 1
}

value() {
  sed --quiet "s/^$1=//p" .env
}

random() {
  openssl rand -hex "$1"
}

# ملفات تُضاف إلى compose.yml
ALSO=()
# غيغابايت للبناء. جُرّب بـ3 ونجح، وهو أبطأ قليلاً
BUILD_MEMORY=4

# كل أمر يسمي مشروعه وملفاته، فلا يصل مشروعاً غيره
compose() {
  docker compose --project-name "$PROJECT" --file compose.yml "${ALSO[@]}" --env-file .env "$@"
}

# المتصفح يحذف 443 من العنوان، فلا يطابق عنواناً كُتب معه
check_address() {
  [[ $1 =~ ^[a-z0-9-]+(\.[a-z0-9-]+)+(:([1-9][0-9]{0,4}))?$ ]] ||
    fail "$1 is not an address like app.example.com or 203.0.113.5:8443"
  local port=${BASH_REMATCH[3]:-8443}
  ((port != 443)) || fail "write $1 without :443, or give it another port"
  ((port <= 65535)) || fail "$port is not a port"
}

check_unique() {
  [[ -z $(printf '%s\n' "$@" | sort | uniq --repeated) ]] || fail "each address must be different from the others"
}

# منفذ داخل الخادم يصل إليه خادم الويب الموجود
check_port() {
  if [[ ! $1 =~ ^[0-9]{4,5}$ ]] || ((10#$1 < 1024 || 10#$1 > 65535)); then fail "$1 is not a free port"; fi
  if (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; then fail "port $1 is taken. ${2:-}"; fi
}

check_docker() {
  [[ $(uname -m) == x86_64 ]] || fail "this package is built for x86_64 servers only"
  command -v openssl >/dev/null || fail "openssl is missing"
  docker info >/dev/null 2>&1 || fail "docker is not running, or this account may not use it"
  docker compose version >/dev/null 2>&1 || fail "docker compose is missing"
  docker buildx version >/dev/null 2>&1 || fail "docker buildx is missing"
}

check_room() {
  local memory disk
  memory=$(awk '/^MemAvailable/ { print int($2 / 1024) }' /proc/meminfo)
  disk=$(df --output=avail --block-size=1M "$(docker info --format '{{.DockerRootDir}}')" | tail -1)
  ((memory >= BUILD_MEMORY * 1000 + 500)) ||
    fail "building needs $BUILD_MEMORY.5 GB of free memory, and only $memory MB is free"
  ((disk >= 17000)) || fail "building needs 17 GB of free disk, and only $disk MB is free"
}

check_server() {
  check_docker
  check_room
}

# معالجان على الأكثر، ويبقى لما يعمل على الخادم واحد على الأقل. والخادم ذو المعالج الواحد نعطي نصفه
build_quota() {
  local spare=$(($(nproc) - 1))
  ((spare > 0)) || { echo 50000 && return; }
  echo $(((spare < 2 ? spare : 2) * 100000))
}

# البناء في حاوية وحدها بحد للذاكرة والمعالج، ودورها بعد غيرها إذا ازدحم الخادم. تزول بعده ومعها ما خزنته
# وبعده أسماء ما يُبنى. وقوسان، فيزول بانتهاء البناء ولا يأخذ مكان ما يُحذف في آخر الأمر كله.
# وتوضع بجانب باقي الحاويات: buildx يضعها في مجموعة لها حصة كاملة فتضيع حصتها الصغيرة
build() (
  trap 'docker buildx rm --force "$BUILDER" >/dev/null 2>&1 || true' EXIT
  docker buildx inspect "$BUILDER" >/dev/null 2>&1 || docker buildx create --name "$BUILDER" \
    --driver docker-container \
    --driver-opt "memory=${BUILD_MEMORY}g" --driver-opt cpu-shares=256 --driver-opt cgroup-parent=/docker \
    --driver-opt cpu-period=100000 --driver-opt "cpu-quota=$(build_quota)" \
    --buildkitd-flags "--oci-max-parallelism 1" >/dev/null
  compose build --builder "$BUILDER" "$@"
)

# بوسم المشروع الذي يضعه Compose. أمر Docker العام للتنظيف يحذف صور غيرنا
drop_images() {
  local ids
  mapfile -t ids < <(
    docker image ls --quiet --no-trunc --filter "label=com.docker.compose.project=$PROJECT" "$@" |
      sort --unique
  )
  ((${#ids[@]} == 0)) || docker image rm "${ids[@]}" >/dev/null || true
}
