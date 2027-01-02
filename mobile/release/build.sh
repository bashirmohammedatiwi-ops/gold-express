#!/usr/bin/env bash
# يبني ملفي أندرويد بلا عنوان سيرفر في release/built، ثم يكمل كلاً منهما sign.sh. الاستعمال: build.sh <رقم النسخة> [training]
# PORTAL=https://… قبله: روابط الطلبات في بوابة التاجر يفتحها تطبيقه، docs/deployment.md
set -euo pipefail
build=$1 training=$([[ ${2:-} == training ]] && echo true || echo false)
cd "$(dirname "$0")/.."
# نسخة لم يُثبَّت شكل ما تعتمد عليه قد يكسرها تغيير في السيرفر ولا يراه أحد
frozen=$(head -n 1 release/contract.jsonl | tr -dc 0-9)
if ((build > frozen)); then
  echo "ثبّت العقد أولاً: FREEZE_APP=$build pnpm --filter @dahab/api exec vitest run test/app-contract.test.ts" >&2
  exit 1
fi
# المنفذ والمسار ليسا من الاسم الذي يتأكد منه أندرويد
portal=${PORTAL:-}
[[ -z $portal || $portal =~ ^https://[a-z0-9.-]+$ ]] || { echo "bad portal: $portal" >&2; exit 1; }
mkdir -p release/built
for app in merchant courier; do
  (cd "$app" && flutter build apk --release --build-number="$build" \
    --dart-define="BUILD=$build" --dart-define="TRAINING=$training" \
    ${portal:+--dart-define="PORTAL=$portal"})
  # النسختان تُبنيان في المكان نفسه، فتُحفظ كل منهما باسمها
  cp "$app/build/app/outputs/flutter-apk/app-release.apk" \
    "release/built/$app-$($training && echo training || echo real).apk"
done
