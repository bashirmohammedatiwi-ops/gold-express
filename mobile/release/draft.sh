#!/usr/bin/env bash
# يضع نتائج فحص الهواتف، الصور وملفي أندرويد، في مسودات إصدار لا يراها إلا أصحاب المستودع: مسودة لكل مجلد. الاستعمال: draft.sh <المجلد>
set -euo pipefail
shopt -s nullglob
# طلبا دمج متزامنان يجب ألا يحذف أحدهما مسودة الآخر أثناء رفع الملف.
suffix=''
if [[ ${GITHUB_REF:-} =~ ^refs/pull/([0-9]+)/merge$ ]]; then
  suffix="-pr-${BASH_REMATCH[1]}"
elif [[ ${GITHUB_REF:-} != refs/heads/main ]]; then
  echo 'مرجع غير معروف لنتائج الهواتف' >&2
  exit 1
fi
for results in "$1"/*/; do
  name="$(basename "$results")$suffix"
  [[ ! -d $results/shots ]] || (cd "$results" && tar -czf shots.tar.gz shots && rm -r shots)
  if previous=$(gh release view "$name" --json isDraft --jq .isDraft 2>/dev/null); then
    if [[ $previous != true ]]; then
      echo "لن نستبدل إصداراً منشوراً $name" >&2
      exit 1
    fi
    gh release delete "$name" --yes
  fi
  gh release create "$name" --draft --title "$name" --notes "$GITHUB_SHA" "$results"*
done
