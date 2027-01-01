#!/usr/bin/env bash
# ينزّل الملفين اللذين بناهما GitHub وجرّبهما على هاتف افتراضي، ويكتب في كل منهما عنوان سيرفره ويوقّعه ويفحص الناتج.
# الاستعمال: STORE_PASSWORD=… sign-draft.sh <المسودة> <real|training> <عنوان التاجر> <عنوان المندوب> <ملف المفتاح> <المجلد>
# المسودة phones-android-35 من main، وphones-android-35-pr-<رقمه> من طلب دمج. يحتاج gh وapksigner وaapt
set -euo pipefail
draft=$1 kind=$2 merchant=$3 courier=$4 key=$5 folder=$6
repo=${REPO:-bashirmohammedatiwi-ops/gold-express}
here=$(dirname "$(realpath "$0")")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
gh api "repos/$repo/releases?per_page=100" --jq ".[] | select(.name == \"$draft\")" >"$work/draft.json"
[[ -s $work/draft.json ]] || { echo "no draft named $draft" >&2; exit 1; }
echo "built from $(jq --raw-output .body "$work/draft.json")"
suffix=$([[ $kind == training ]] && echo .training || true)
for app in merchant courier; do
  file=$app-$kind.apk
  id=$(jq ".assets[] | select(.name == \"$file\") | .id" "$work/draft.json")
  [[ -n $id ]] || { echo "$draft has no $file" >&2; exit 1; }
  gh api "repos/$repo/releases/assets/$id" --header 'Accept: application/octet-stream' >"$work/$file"
  # build وname من الملف نفسه: من ثبّت رقماً لا يقبل هاتفه أقل منه
  badge=$(aapt dump badging "$work/$file")
  name=$(sed -n "s/^package: name='\([^']*\)'.*/\1/p" <<<"$badge")
  build=$(sed -n "s/^package:.*versionCode='\([^']*\)'.*/\1/p" <<<"$badge")
  [[ $name == com.dahabexpress.$app$suffix ]] || { echo "$file is $name" >&2; exit 1; }
  signed=$folder/dahab-$app-$([[ $kind == real ]] || echo "$kind-")$build.apk
  "$here/sign.sh" "$work/$file" "${!app}" "$key" "$signed"
  [[ $(unzip -p "$signed" assets/flutter_assets/server-address.txt) == "${!app}" ]]
  echo "$signed: $name, build $build, ${!app}"
done
