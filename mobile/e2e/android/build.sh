#!/usr/bin/env bash
# يبني ملفي التنصيب. الاستعمال: build.sh <عنوان التاجر> <عنوان المندوب> <رقم النسخة> [training]
set -euo pipefail
merchant=$1 courier=$2 build=$3 training=$([[ ${4:-} == training ]] && echo true || echo false)
cd "$(dirname "$0")/../.."
for app in merchant courier; do
  (cd "$app" && flutter build apk --release --build-number="$build" \
    --dart-define="BUILD=$build" --dart-define="API=${!app}" --dart-define="TRAINING=$training")
done
