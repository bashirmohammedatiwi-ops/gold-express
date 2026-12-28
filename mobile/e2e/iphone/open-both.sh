#!/usr/bin/env bash
# يفتح التطبيقين على محاكي آيفون ويصورهما: يبدآن بلا توقف. الاستعمال: open-both.sh <مجلد الصور>
set -euo pipefail
mkdir -p "$1"
shots=$(cd "$1" && pwd)
cd "$(dirname "$0")/../.."
phone=$(xcrun simctl list devices available | grep -m1 -oE 'iPhone.*\([0-9A-F-]{36}\)' | grep -oE '[0-9A-F-]{36}')
xcrun simctl bootstatus "$phone" -b
for app in merchant courier; do
  xcrun simctl install "$phone" "$app/build/ios/iphonesimulator/Runner.app"
  xcrun simctl launch "$phone" "com.dahabexpress.$app"
  sleep 20
  # يرمي خطأ إذا توقف التطبيق بعد فتحه
  xcrun simctl spawn "$phone" launchctl list | grep "com.dahabexpress.$app"
  xcrun simctl io "$phone" screenshot "$shots/iphone-$app.png"
done
