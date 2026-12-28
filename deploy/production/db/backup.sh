#!/usr/bin/env bash
# النسخ الاحتياطي: القاعدة بـpgBackRest والصور بـrclone، مشفرة قبل أن تخرج، إلى شركة غير التي تستضيفنا.
# يعمل وحده بأمر watch. وكل نجاح يُكتب في system_signs، ومنه ينبه /api/health/alarms إذا سكت.
set -euo pipefail
shopt -s inherit_errexit

readonly DRILL=/drill
# ما حُذف من الصور يبقى هنا هذه الأيام، ثم يزول. حذف بالخطأ يُسترجع، وما انتهت مدته لا يبقى للأبد
readonly KEEP_DAYS=30
readonly RETRY_AFTER=3600

export RCLONE_CONFIG_COPY_PASSWORD
RCLONE_CONFIG_COPY_PASSWORD=$(rclone obscure "$BACKUP_PASSWORD")
# الصور عندنا: مخزن خارجي إذا كُتب عنوانه، وإلا مجلد السيرفر
photos=/data/photos
if [[ -n ${BUCKET_URL:-} ]]; then
  address=${BUCKET_URL#*://}
  export RCLONE_CONFIG_LIVE_ENDPOINT=${BUCKET_URL%%://*}://${address%%/*}
  photos=live:${address#*/}/photos
fi

# واحد في كل وقت: من طلب نسخة والليلية تعمل ينتظرها
alone() {
  exec 9>/run/backup.lock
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
       on conflict (key) do update set ok_at = excluded.ok_at"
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

save_photos() {
  # خادم جديد لم تصله صورة بعد
  [[ $photos == live:* || -d $photos ]] || return 0
  rclone sync "$photos" copy:now --backup-dir "copy:removed/$(date +%F)"
  local day oldest
  oldest=$(date --date="$KEEP_DAYS days ago" +%F)
  while read -r day; do
    [[ $day < $oldest ]] && rclone purge "copy:removed/$day"
  done < <(rclone lsf --dirs-only --dir-slash=false copy:removed 2>/dev/null) || true
}

save() {
  save_database
  save_photos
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
  trap drop_drill EXIT
  as_db pgbackrest --stanza=dahab --pg1-path="$DRILL/data" --archive-mode=off restore
  as_db pg_ctl --pgdata "$DRILL/data" --wait --timeout 7200 --log "$DRILL/data/log" --options \
    "-c listen_addresses= -c unix_socket_directories=$DRILL/data -c shared_buffers=128MB" start >/dev/null ||
    { tail -20 "$DRILL/data/log" >&2 && fail "the restored database did not start"; }

  local copy=(--host "$DRILL/data")
  [[ $(ask "select ok_at from system_signs where key = 'restore_mark'" "${copy[@]}") == "$mark" ]] ||
    fail "the restored database misses the last minutes"
  [[ $(ask "select count(*) >= $lines from ledger_lines" "${copy[@]}") == t ]] ||
    fail "the restored ledger is shorter than ours"
  [[ $(ask "select coalesce(sum(balance), 0) = 0 from accounts" "${copy[@]}") == t ]] ||
    fail "the restored ledger does not balance"
  check_photos
  sign restore_test
  echo "restore test passed: $lines ledger lines, and the mark of $mark came back"
}

# جزء من 256 من الصور يُقرأ من النسخة كاملاً ويُقارن بالأصل. يومان، فما حُذف أو أُضيف الليلة لا يُحسب فرقاً
check_photos() {
  [[ $photos == live:* || -d $photos ]] || return 0
  rclone check "$photos" copy:now --one-way --download --min-age 2d \
    --include "$(printf '%02x' $((RANDOM % 256)))*"
}

drop_drill() {
  [[ ! -f $DRILL/data/postmaster.pid ]] ||
    as_db pg_ctl --pgdata "$DRILL/data" --mode immediate stop >/dev/null || true
  rm -rf "$DRILL/data"
}

# لخادم جديد، أو للرجوع إلى دقيقة قبل خطأ. القاعدة واقفة، وproduction.sh سأل قبل أن يصل هنا
restore() {
  local target=()
  [[ -z ${1:-} ]] || target=(--type=time "--target=$1" --target-action=promote)
  install --directory --owner postgres --mode 700 "$PGDATA"
  as_db pgbackrest --stanza=dahab --delta "${target[@]}" restore
  # الناقصة وحدها. والتي بقيت عندنا لا تُمس
  rclone copy copy:now "$photos" --ignore-existing
  [[ $photos == live:* || ! -d $photos ]] || chown --recursive 1000:1000 "$photos"
}

watch() {
  until as_db pgbackrest --stanza=dahab stanza-create; do sleep 60; done
  while true; do
    if older_than backup '25 hours' || { [[ $(date +%H) == 02 ]] && older_than backup '3 hours'; }; then
      "$0" save || { echo "backup failed, trying again in an hour" >&2 && sleep "$RETRY_AFTER"; }
    elif older_than restore_test '30 days'; then
      "$0" restore-test || { echo "restore test failed, trying again in an hour" >&2 && sleep "$RETRY_AFTER"; }
    fi
    sleep 300
  done
}

case ${1:-} in
  watch) watch ;;
  save) alone && save ;;
  restore-test) alone && restore_test ;;
  restore) restore "${2:-}" ;;
  *) fail "usage: backup.sh watch | save | restore-test | restore [time]" ;;
esac
