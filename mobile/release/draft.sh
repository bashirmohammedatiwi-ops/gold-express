#!/usr/bin/env bash
# يضع نتائج فحص الهواتف، الصور وملفي أندرويد، في مسودات إصدار لا يراها إلا أصحاب المستودع: مسودة لكل مجلد. الاستعمال: draft.sh <المجلد>
set -euo pipefail
shopt -s nullglob
for results in "$1"/*/; do
  name=$(basename "$results")
  [[ ! -d $results/shots ]] || (cd "$results" && tar -czf shots.tar.gz shots && rm -r shots)
  gh release delete "$name" --yes 2> /dev/null || true
  gh release create "$name" --draft --title "$name" --notes "$GITHUB_SHA" "$results"*
done
