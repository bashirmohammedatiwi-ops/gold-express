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

# كل أمر يسمي مشروعه وملفيه، فلا يصل مشروعاً غيره
compose() {
  docker compose --project-name "$PROJECT" --file compose.yml --env-file .env "$@"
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
  ((memory >= 4500)) || fail "building needs 4.5 GB of free memory, and only $memory MB is free"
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
    --driver-opt memory=4g --driver-opt cpu-shares=256 --driver-opt cgroup-parent=/docker \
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
