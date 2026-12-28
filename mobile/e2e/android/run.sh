#!/usr/bin/env bash
# يثبّت الملفين على الهاتف الموصول ويجربهما أمام نسخة تدريب على 4100
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -z ${SHOTS:-} ]] || mkdir -p "$SHOTS"
for app in merchant courier; do
  adb install -r "../$app/build/app/outputs/flutter-apk/app-release.apk"
done
adb logcat --clear
status=0
pnpm exec playwright test --config playwright.android.config.ts || status=$?
# توقف التطبيق يُكتب هنا، لا في الاختبار
[[ -z ${SHOTS:-} ]] || adb logcat -d '*:E' flutter:V > "$SHOTS/phone.log"
exit "$status"
