#!/usr/bin/env bash
# يثبّت الملفات الأربعة على الهاتف الموصول: ملفا التدريب أمام نسخة تدريب على 4100، والحقيقيان أمام سيرفر حقيقي فارغ على 4200
set -euo pipefail
PATH=$PATH:$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
cd "$(dirname "$0")/.."
[[ -z ${SHOTS:-} ]] || mkdir -p "$SHOTS"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export STORE_PASSWORD=only-for-tests
keytool -genkeypair -keystore "$work/key.p12" -storetype PKCS12 -storepass "$STORE_PASSWORD" \
  -alias tests -keyalg RSA -keysize 2048 -dname CN=tests
for kind in training real; do
  port=$([[ $kind == real ]] && echo 4200 || echo 4100)
  for app in merchant courier; do
    # 10.0.2.2 هو هذا الجهاز كما يراه الهاتف الافتراضي
    ../release/sign.sh "../release/built/$app-$kind.apk" \
      "http://10.0.2.2:$port" "$work/key.p12" "$work/$app-$kind.apk"
    adb install "$work/$app-$kind.apk"
  done
done
# الهاتف الافتراضي البطيء يعرض «لا يستجيب» عن شاشته الرئيسية فوق تطبيقنا
adb shell settings put global hide_error_dialogs 1
adb logcat --clear
status=0
pnpm exec playwright test --config playwright.android.config.ts courier merchant || status=$?
API=http://localhost:4200/api pnpm exec playwright test --config playwright.android.config.ts real || status=$?
# توقف التطبيق يُكتب هنا، لا في الاختبار
[[ -z ${SHOTS:-} ]] || adb logcat -d '*:E' flutter:V > "$SHOTS/phone.log"
exit "$status"
