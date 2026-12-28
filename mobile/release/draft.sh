#!/usr/bin/env bash
# يضع صور الفحص، وملفي أندرويد إذا بُنيا، في مسودة إصدار لا يراها إلا أصحاب المستودع. الاستعمال: draft.sh <الاسم> <مجلد الصور>
set -euo pipefail
name=phones-$1
work=$(mktemp -d)
[[ ! -d $2 ]] || tar -czf "$work/shots.tar.gz" -C "$2" .
for app in merchant courier; do
  built=mobile/$app/build/app/outputs/flutter-apk/app-release.apk
  [[ ! -f $built ]] || cp "$built" "$work/$app.apk"
done
gh release delete "$name" --yes 2> /dev/null || true
gh release create "$name" --draft --title "$name" --notes "$GITHUB_SHA" "$work"/*
