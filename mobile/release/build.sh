#!/usr/bin/env bash
# يبني ملفي أندرويد بلا عنوان سيرفر، ثم يكمل كلاً منهما sign.sh. الاستعمال: build.sh <رقم النسخة> [training]
set -euo pipefail
build=$1 training=$([[ ${2:-} == training ]] && echo true || echo false)
cd "$(dirname "$0")/.."
for app in merchant courier; do
  (cd "$app" && flutter build apk --release --build-number="$build" \
    --dart-define="BUILD=$build" --dart-define="TRAINING=$training")
done
