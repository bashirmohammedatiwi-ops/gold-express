#!/usr/bin/env bash
# يكتب عنوان السيرفر في ملف التنصيب ثم يوقّعه، فلا يدخل العنوان ولا المفتاح المستودع.
# الاستعمال: STORE_PASSWORD=… sign.sh <الملف المبني> <https://العنوان:المنفذ> <ملف المفتاح> <الملف الناتج>
set -euo pipefail
built=$(realpath "$1") address=$2 key=$(realpath "$3") signed=$(realpath -m "$4")
# http يرسل الجلسة مكشوفة، فهو لهذا الجهاز وحده كما يراه هاتفه الافتراضي
[[ $address =~ ^(https://[^/[:space:]]+|http://(10\.0\.2\.2|localhost)(:[0-9]+)?)$ ]] || { echo "bad address: $address" >&2; exit 1; }
: "${STORE_PASSWORD:?}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/assets/flutter_assets" "$(dirname "$signed")"
echo "$address" > "$work/assets/flutter_assets/server-address.txt"
cp "$built" "$work/app.apk"
# في آخر الملف، فلا يتحرك ما قبله عن المحاذاة التي بُني بها
(cd "$work" && zip --quiet app.apk assets/flutter_assets/server-address.txt)
apksigner sign --v4-signing-enabled false --ks "$key" --ks-pass env:STORE_PASSWORD --out "$signed" "$work/app.apk"
apksigner verify "$signed"
