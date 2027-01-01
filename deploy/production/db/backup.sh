#!/usr/bin/env bash
# النسخ الاحتياطي: القاعدة بـpgBackRest والصور بـrclone، مشفرة قبل أن تخرج، إلى شركة غير التي تستضيفنا.
# يعمل وحده بأمر watch. وكل نجاح يُكتب في system_signs، ومنه ينبه /api/health/alarms إذا سكت.
set -euo pipefail
shopt -s inherit_errexit

# ما حُذف من الصور يبقى هنا هذه الأيام، ثم يزول. حذف بالخطأ يُسترجع، وما انتهت مدته لا يبقى للأبد
readonly KEEP_DAYS=30
readonly RETRY_AFTER=3600

# واحد في كل وقت، ولو من حاوية أخرى: من طلب نسخة والليلية تعمل ينتظرها
alone() {
  exec 9>"$DRILL/backup.lock"
  flock 9
}

fail() {
  echo "error: $*" >&2
  exit 1
}

# القاعدة لا تعمل بحساب root، وrclone يحتاجه ليقرأ صوراً يملكها السيرفر
as_db() {
  gosu postgres "$@"
}

ask() {
  as_db psql --no-psqlrc --quiet --tuples-only --no-align --set ON_ERROR_STOP=1 \
    --username postgres --dbname dahab "${@:2}" --command "$1"
}

sign() {
  ask "insert into system_signs (key, ok_at) values ('$1', now())
       on conflict (key) do update set ok_at = excluded.ok_at, failing_since = null"
}

# لا يمحو الفشل آخر نجاح، ولا تعيد المحاولة التالية كتابة بداية الفشل.
finish_attempt() {
  local status=$1
  trap - EXIT
  if ((status != 0)); then
    ask "insert into system_signs (key, failing_since) values ('$attempt', now())
         on conflict (key) do update set failing_since = coalesce(system_signs.failing_since, excluded.failing_since)" ||
      echo "could not record failed $attempt" >&2
  fi
  if [[ ${drill_open:-} == yes ]]; then drop_drill; fi
  if [[ -n ${inventory:-} ]]; then rm -rf -- "$inventory"; fi
  exit "$status"
}

older_than() {
  [[ $(ask "select coalesce((select ok_at < now() - interval '$2' from system_signs
                             where key = '$1'), true)") == t ]]
}

# كاملة ليلة الجمعة، وفي غيرها ما تغيّر منذ آخر كاملة
save_database() {
  local kind=diff
  [[ $(date +%u) != 5 ]] || kind=full
  as_db pgbackrest --stanza=dahab --type="$kind" backup
}

# 3 يعني أن المكان لم يُكتب فيه شيء بعد
or_nothing_there() {
  "$@" || (($? == 3))
}

names() {
  or_nothing_there rclone lsf --files-only --recursive "$1" | sort
}

# ما نحذفه نحن بعد مدته قليل كل ليلة. إذا اختفى أكثر فالأغلب أن الأصل ضاع أو تغير مكانه، والنسخة هي الباقية
refuse_big_loss() {
  local had lost
  # ننتظر نجاح القائمتين قبل المقارنة، فالأنبوب داخل <(...) قد يفشل ويبقى comm ناجحاً.
  names copy:now >"$inventory/previous"
  had=$(wc -l <"$inventory/previous")
  lost=$(comm -13 "$inventory/current" "$inventory/previous" | wc -l)
  ((had == 0 || (lost < had && lost <= had / 10 + 20))) ||
    fail "$lost of $had photos are gone from the server. If that is right: ./production.sh backup accept-removed"
}

save_photos() {
  inventory=$(mktemp -d "$DRILL/photos.XXXXXXXX")
  if [[ $photos == live:* || -d $photos ]]; then
    names "$photos" >"$inventory/current"
  else
    : >"$inventory/current"
  fi
  [[ ${1:-} == accept-removed ]] || refuse_big_loss
  # لا نمحو آخر نسخة إذا كان المجلد فارغاً، ولو كان الخادم جديداً.
  [[ -s $inventory/current ]] || return 0
  rclone sync "$photos" copy:now --backup-dir "copy:removed/$(date +%F)"
  local day oldest
  oldest=$(date --date="$KEEP_DAYS days ago" +%F)
  while read -r day; do
    [[ $day < $oldest ]] && rclone purge "copy:removed/$day"
  done < <(rclone lsf --dirs-only --dir-slash=false copy:removed 2>/dev/null) || true
}

save() {
  save_database
  save_photos "${1:-}"
  sign backup
  echo "backup finished"
}

# نسخة لم تُسترجع لا تُحسب نسخة. قاعدة كاملة من المخزن وحده، تعمل بجانب الأصل ثم تُحذف
restore_test() {
  local size free lines mark
  size=$(ask "select pg_database_size('dahab') / 1048576")
  free=$(df --output=avail --block-size=1M "$DRILL" | tail -1)
  ((free > size * 13 / 10 + 1024)) || fail "the restore test needs $size MB and more, $free MB is free"
  # علامة تُكتب الآن، ثم يُنتظر حتى يصل سجلها إلى المخزن. إذا رجعت فلا يضيع إلا آخر دقيقة
  sign restore_mark
  mark=$(ask "select ok_at from system_signs where key = 'restore_mark'")
  lines=$(ask "select count(*) from ledger_lines")
  as_db pgbackrest --stanza=dahab check

  drop_drill
  install --directory --owner postgres --mode 700 "$DRILL/data"
  drill_open=yes
  local began=$SECONDS took
  as_db pgbackrest --stanza=dahab --pg1-path="$DRILL/data" --archive-mode=off restore
  as_db pg_ctl --pgdata "$DRILL/data" --wait --timeout 7200 --log "$DRILL/data/log" --options \
    "-c listen_addresses= -c unix_socket_directories=$DRILL/data -c shared_buffers=128MB" start >/dev/null ||
    { tail -20 "$DRILL/data/log" >&2 && fail "the restored database did not start"; }
  wait_for_restore "$((began + 7200))"
  # هذا هو زمن رجوع القاعدة إذا ضاع الخادم. راجع «خطة الطوارئ» في docs/deployment.md
  took=$((SECONDS - began))

  local copy=(--host "$DRILL/data")
  [[ $(ask "select ok_at from system_signs where key = 'restore_mark'" "${copy[@]}") == "$mark" ]] ||
    fail "the restored database misses the last minutes"
  [[ $(ask "select count(*) >= $lines from ledger_lines" "${copy[@]}") == t ]] ||
    fail "the restored ledger is shorter than ours"
  [[ $(ask "select coalesce(sum(balance), 0) = 0 from accounts" "${copy[@]}") == t ]] ||
    fail "the restored ledger does not balance"
  verify_restored
  check_photos
  drop_drill
  drill_open=no
  sign restore_test
  echo "restore test passed: $lines ledger lines, and the mark of $mark came back"
  echo "the database came back in $((took / 60))m $((took % 60))s"
}

# قد يُعلن pg_ctl بدء الخادم قبل قبول الاتصال أو قبل الانتهاء من تطبيق السجل.
# لا نفحص العلامة حتى ترد النسخة نفسها بأنها خرجت من الاسترجاع.
wait_for_restore() {
  local deadline=$1 ready
  while ((SECONDS < deadline)); do
    if ready=$(ask "select not pg_is_in_recovery()" --host "$DRILL/data" 2>/dev/null) && [[ $ready == t ]]; then
      return 0
    fi
    as_db pg_ctl --pgdata "$DRILL/data" status >/dev/null ||
      fail "the restored database stopped during recovery"
    sleep 1
  done
  fail "the restored database did not finish recovery in time"
}

# على مقبس النسخة فقط. قد يبقى مجموع الدفتر صفراً رغم اختلاف حسابين أو سقوط تسليم.
verify_restored() {
  local query counts
  query=$(cat "$(dirname "${BASH_SOURCE[0]}")/verify-restored.sql")
  counts=$(ask "$query" --host "$DRILL/data" --command "set default_transaction_read_only = on")
  [[ $counts == '0|0|0' ]] || fail "restored copy disagrees (accounts|entries|deliveries): $counts"
}

# جزء من 256 من الصور يُقرأ من النسخة كاملاً ويُقارن بالأصل. يومان، فما حُذف أو أُضيف الليلة لا يُحسب فرقاً
check_photos() {
  [[ $photos == live:* || -d $photos ]] || return 0
  rclone check "$photos" copy:now --one-way --download --min-age 2d \
    --include "$(printf '%02x' $((RANDOM % 256)))*"
}

drop_drill() {
  [[ ! -f $DRILL/data/postmaster.pid ]] ||
    as_db pg_ctl --pgdata "$DRILL/data" --mode immediate stop >/dev/null || fail "could not stop the restored copy"
  rm -rf "$DRILL/data"
}

# من قرص الخادم إلى المخزن الخارجي. المخزن بلا المجلدات الـ256، فيُنقل كل منها وحده، ومعه نسخته الاحتياطية.
# production.sh يستدعيه مرتين: قبل أن تتحول السيرفرات، وبعدها لما رُفع بينهما. ولا يحذف إلا ما تأكد وصوله
move_photos() {
  [[ $photos == live:* ]] || return 0
  local kind folder
  for kind in photos files; do
    [[ -d /data/$kind ]] || continue
    for folder in "/data/$kind"/*/; do
      [[ -d $folder ]] || continue
      rclone copy "$folder" "${photos%photos}$kind"
      [[ ${1:-} == finish ]] || continue
      rclone check "$folder" "${photos%photos}$kind" --one-way
      # rclone لا ينقل من مجلد إلى الذي فوقه، فتمر من جانبه
      [[ $kind == files ]] || or_nothing_there rclone move "copy:now/$(basename "$folder")" copy:moving
    done
    [[ ${1:-} != finish || $kind == files ]] || or_nothing_there rclone move copy:moving copy:now
    [[ ${1:-} != finish ]] || rm -rf "/data/$kind"
  done
}

# يُفحص قبل أن يقف النظام: وقت لا نسخة له يترك القاعدة بلا بداية. يطبعه كما يفهمه pgBackRest
check_time() {
  local at first
  at=$(date --date="$1" +%s) || fail "write the time like '2027-03-01 14:25'"
  ((at < $(date +%s) - 120)) || fail "the time must be at least two minutes ago"
  first=$(as_db pgbackrest --stanza=dahab --output=json info | grep --only-matching '"stop":[0-9]\{9,\}' |
    cut --delimiter=: --fields=2 | sort --numeric-sort | head -1)
  [[ -n $first ]] || fail "there is no backup to go back to"
  ((at > first)) || fail "the oldest backup ended at $(date --date="@$first" '+%F %T%:z'), after that time"
  date --date="@$at" '+%F %T%:z'
}

# ما حُذف قبل نقل الصور إلى المخزن بقي في مجلداته، والسيرفر يقرأ المخزن بلا مجلدات
bring_back() {
  if [[ $photos != live:* ]]; then
    rclone copy "$1" "$photos" --ignore-existing
    return
  fi
  local folder
  while read -r folder; do
    rclone copy "$1/$folder" "$photos" --max-depth 1 --ignore-existing
  done < <(echo && rclone lsf --dirs-only "$1")
}

# لخادم جديد، أو للرجوع إلى دقيقة قبل خطأ. القاعدة واقفة، وproduction.sh سأل قبل أن يصل هنا
restore() {
  local target=()
  [[ -z ${1:-} ]] || target=(--type=time "--target=$1" --target-action=promote)
  install --directory --owner postgres --mode 700 "$PGDATA"
  as_db pgbackrest --stanza=dahab --delta "${target[@]}" restore
  # الناقصة وحدها. والتي بقيت عندنا لا تُمس
  rclone copy copy:now "$photos" --ignore-existing
  # صورة حُذفت بعد ذلك الوقت ترجع مع سطرها في القاعدة
  local day
  while read -r day; do
    [[ $day < ${1%% *} ]] || bring_back "copy:removed/$day"
  done < <([[ -z ${1:-} ]] || rclone lsf --dirs-only --dir-slash=false copy:removed)
  # القرص الجديد يملكه root، والسيرفر يكتب فيه بحساب 1000
  chown --recursive 1000:1000 /data
}

has_copy() {
  as_db pgbackrest --stanza=dahab --output=json info | grep '"stop":[0-9]\{9,\}' >/dev/null
}

watch() {
  until as_db pgbackrest --stanza=dahab stanza-create; do sleep 60; done
  # مخزن جديد كُتب في .env: آخر نجاح كان في مكان آخر، فلا ننتظر الليل
  has_copy || "$0" save || echo "the first backup in this place failed" >&2
  while true; do
    if older_than backup '25 hours' || { [[ $(date +%H) == 02 ]] && older_than backup '3 hours'; }; then
      "$0" save || { echo "backup failed, trying again in an hour" >&2 && sleep "$RETRY_AFTER"; }
    elif older_than restore_test '30 days'; then
      "$0" restore-test || { echo "restore test failed, trying again in an hour" >&2 && sleep "$RETRY_AFTER"; }
    fi
    sleep 300
  done
}

# الاختبار المعزول يحمّل الدوال وحدها، بلا اتصال بالقاعدة أو المخزن.
[[ ${BASH_SOURCE[0]} == "$0" ]] || return 0

readonly DRILL=/drill
inventory=
drill_open=no
case ${1:-} in
  save|restore-test)
    alone
    attempt=backup
    if [[ $1 == restore-test ]]; then attempt=restore_test; fi
    trap 'finish_attempt "$?"' EXIT
    ;;
esac

export RCLONE_CONFIG_COPY_PASSWORD
# تُقرأ ولا تُكتب في الأمر، فلا يراها من يعرض البرامج العاملة
RCLONE_CONFIG_COPY_PASSWORD=$(rclone obscure - <<<"$BACKUP_PASSWORD")
# الصور عندنا: مخزن خارجي إذا كُتب عنوانه، وإلا مجلد السيرفر
photos=/data/photos
if [[ -n ${BUCKET_URL:-} ]]; then
  address=${BUCKET_URL#*://}
  export RCLONE_CONFIG_LIVE_ENDPOINT=${BUCKET_URL%%://*}://${address%%/*}
  photos=live:${address#*/}/photos
fi

case ${1:-} in
  watch) watch ;;
  save) save "${2:-}" ;;
  restore-test) restore_test ;;
  move-photos) alone && move_photos "${2:-}" ;;
  check-time) check_time "$2" ;;
  has-copy) has_copy ;;
  restore) restore "${2:-}" ;;
  *) fail "usage: backup.sh watch | save [accept-removed] | restore-test | move-photos [finish] | check-time <time> | has-copy | restore [time]" ;;
esac
