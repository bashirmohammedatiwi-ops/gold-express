#!/usr/bin/env bash
# يفتح التطبيقين على محاكي آيفون ويصورهما: يبدآن بلا توقف ويسألان السيرفر. الاستعمال: open-both.sh <مجلد الصور>
set -euo pipefail
mkdir -p "$1"
shots=$(cd "$1" && pwd)
cd "$(dirname "$0")/../.."
python3 -u e2e/iphone/nobody.py 2>> "$shots/asked.log" &
trap 'kill %1' EXIT
phone=$(xcrun simctl list devices available | grep -m1 -oE 'iPhone.*\([0-9A-F-]{36}\)' | grep -oE '[0-9A-F-]{36}')
xcrun simctl bootstatus "$phone" -b
for app in merchant courier; do
  built=$app/build/ios/iphonesimulator/Runner.app
  # المحاكي يرى الجهاز الذي يعمل عليه باسم localhost
  echo http://localhost:4100 > "$built/Frameworks/App.framework/flutter_assets/server-address.txt"
  xcrun simctl install "$phone" "$built"
  : > "$shots/asked.log"
  xcrun simctl launch "$phone" "com.dahabexpress.$app"
  # محاكٍ بدأ الآن قد يتأخر دقيقة قبل أن يعمل فيه شيء
  for _ in $(seq 60); do grep -q "GET /api/" "$shots/asked.log" && break; sleep 2; done
  sleep 10
  # يرمي خطأ إذا توقف التطبيق بعد فتحه
  xcrun simctl spawn "$phone" launchctl list | grep "com.dahabexpress.$app"
  xcrun simctl io "$phone" screenshot "$shots/iphone-$app.png"
  grep "GET /api/" "$shots/asked.log"
done
