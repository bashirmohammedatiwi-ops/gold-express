#!/usr/bin/env bash
# يثبّت الملفين على الهاتف الموصول ويجربهما أمام نسخة تدريب على 4100
set -euo pipefail
PATH=$PATH:$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
cd "$(dirname "$0")/.."
[[ -z ${SHOTS:-} ]] || mkdir -p "$SHOTS"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export STORE_PASSWORD=only-for-tests
keytool -genkeypair -keystore "$work/key.p12" -storetype PKCS12 -storepass "$STORE_PASSWORD" \
  -alias tests -keyalg RSA -keysize 2048 -dname CN=tests
for app in merchant courier; do
  # 10.0.2.2 هو هذا الجهاز كما يراه الهاتف الافتراضي
  ../release/sign.sh "../$app/build/app/outputs/flutter-apk/app-release.apk" \
    http://10.0.2.2:4100 "$work/key.p12" "$work/$app.apk"
  adb install "$work/$app.apk"
done
# الهاتف الافتراضي البطيء يعرض «لا يستجيب» عن شاشته الرئيسية فوق تطبيقنا
adb shell settings put global hide_error_dialogs 1
adb logcat --clear
status=0
pnpm exec playwright test --config playwright.android.config.ts || status=$?
# توقف التطبيق يُكتب هنا، لا في الاختبار
[[ -z ${SHOTS:-} ]] || adb logcat -d '*:E' flutter:V > "$SHOTS/phone.log"
exit "$status"
