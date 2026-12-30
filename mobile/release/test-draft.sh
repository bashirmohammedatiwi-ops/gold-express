#!/usr/bin/env bash
# لا اتصال خارجي. كل مجلد هنا يمثّل مسودة باسمها وعلامتها.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export work
mkdir -p "$work/bin" "$work/releases"
cat >"$work/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -euo pipefail
[[ $1 == release ]]
dest="$work/releases/$3"
case "$2" in
  view) [[ -d $dest ]] || exit 1; cat "$dest/draft" ;;
  delete) [[ $(cat "$dest/draft") == true ]]; rm -r "$dest" ;;
  create)
    [[ $4 == --draft && $6 == "$3" ]]
    mkdir "$dest"
    echo true >"$dest/draft"
    echo "$8" >"$dest/commit"
    [[ -e $9 ]]
    ;;
  *) exit 2 ;;
esac
MOCK
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH"
script="$(dirname "$0")/draft.sh"
upload() {
  local data="$work/results-$2"
  mkdir -p "$data/phones-android-35/shots"
  touch "$data/phones-android-35/shots/home.png"
  GITHUB_REF="$1" GITHUB_SHA="$2" bash "$script" "$data"
}
upload refs/pull/11/merge first &
pid=$!
upload refs/pull/12/merge second
wait "$pid"
upload refs/heads/main base
upload refs/pull/12/merge newer
root="$work/releases/phones-android-35"
[[ $(cat "$root-pr-11/commit") == first ]]
[[ $(cat "$root-pr-12/commit") == newer ]]
[[ $(cat "$root/commit") == base ]]
echo false >"$root/draft"
if upload refs/heads/main again 2>/dev/null; then exit 1; fi
if upload refs/heads/unrelated branch 2>/dev/null; then exit 1; fi
[[ $(cat "$root/commit") == base ]]
