#!/usr/bin/env bash
# لا قاعدة ولا مخزن هنا. كل سيناريو في Bash مستقل حتى يبقى مفعول errexit وEXIT كما في الحاوية.
set -euo pipefail

if [[ $# == 2 ]]; then
  source "$(dirname "$0")/db/backup.sh"
  readonly DRILL=$1
  scenario=$2
  photos="$DRILL/origin"
  inventory=
  drill_open=no
  ask() {
    if [[ $1 == "insert into system_signs"* ]]; then
      echo "$1" >>"$DRILL/signs"
      return
    fi
    if [[ $1 == "select not pg_is_in_recovery()" ]]; then
      [[ $2 == --host && $3 == "$DRILL/data" ]] || exit 64
      echo attempt >>"$DRILL/polls"
      case $(wc -l <"$DRILL/polls" | tr -d ' ') in
        1) return 2 ;;
        2) echo f ;;
        *) echo t ;;
      esac
      return
    fi
    [[ $1 == *account_mismatches* && $1 == *entry_mismatches* && $1 == *delivery_mismatches* ]] || exit 60
    [[ $2 == --host && $3 == "$DRILL/data" && $4 == --command && $5 == "set default_transaction_read_only = on" ]] || exit 61
    [[ $scenario != query-error ]] || return 2
    echo "$scenario"
  }
  as_db() {
    [[ $* == "pg_ctl --pgdata $DRILL/data status" && $scenario != stopped ]]
  }
  sleep() { :; }
  date() { echo 2026-12-31; }
  rclone() {
    case $1 in
      lsf)
        [[ $2 != --dirs-only ]] || return 0
        if [[ $4 == copy:now ]]; then
          [[ $scenario != copy-error ]] || return 5
          [[ $scenario != first && $scenario != fresh ]] || return 3
          echo a
        else
          [[ $scenario != source-error ]] || return 5
          [[ $scenario != empty && $scenario != fresh ]] || return 0
          echo a
        fi ;;
      sync)
        [[ $2 == "$photos" && $3 == copy:now ]] || exit 62
        touch "$DRILL/synced"
        [[ $scenario != sync-error ]] ;;
      *) exit 63 ;;
    esac
  }
  if [[ $scenario == photo-* ]]; then
    scenario=${scenario#photo-}
    attempt=backup
    trap 'finish_attempt "$?"' EXIT
    if [[ $scenario != missing ]]; then mkdir "$photos"; fi
    save_photos
  else
    attempt=restore_test
    trap 'finish_attempt "$?"' EXIT
    case $scenario in
      replay|stopped)
        wait_for_restore "$((SECONDS + 30))"
        [[ $(wc -l <"$DRILL/polls") -eq 3 ]] ;;
      timeout) wait_for_restore "$SECONDS" ;;
      *) verify_restored ;;
    esac
  fi
  sign "$attempt"
  exit 0
fi

room=$(mktemp -d)
trap 'rm -rf -- "$room"' EXIT
check() {
  local dir="$room/$1" key=restore_test outcome=ok
  mkdir "$dir"
  [[ $1 != photo-* ]] || key=backup
  "$BASH" "$0" "$dir" "$1" >"$dir/log" 2>&1 || outcome=failed
  [[ $outcome == "$2" ]] || { cat "$dir/log" >&2; echo "unexpected $outcome for $1" >&2; exit 1; }
  grep -Fq "values ('$key'," "$dir/signs"
  if [[ $outcome == ok ]]; then
    grep -Fq 'ok_at = excluded.ok_at, failing_since = null' "$dir/signs"
  else
    grep -Fq 'failing_since = coalesce(system_signs.failing_since, excluded.failing_since)' "$dir/signs"
    if grep -q 'ok_at' "$dir/signs"; then exit 1; fi
  fi
  if [[ ${3:-} == sync ]]; then [[ -f $dir/synced ]]; else [[ ! -f $dir/synced ]]; fi
  [[ -z $(find "$dir" -name 'photos.*') ]]
}

check replay ok
check stopped failed
check timeout failed
check '0|0|0' ok
for result in '1|0|0' '0|1|0' '0|0|1' '0|0' '0|0|0|1' query-error; do
  check "$result" failed
done
check photo-first ok sync
check photo-fresh ok
check photo-existing ok sync
check photo-empty failed
check photo-missing failed
check photo-source-error failed
check photo-copy-error failed
check photo-sync-error failed sync
# من على الخادم يرى أوامر ما يعمل كلها، فكلمة النسخ لا تُكتب في أمر. والوقت الخاطئ يوقفه قبل أن يحتاج قاعدة
mkdir "$room/bin"
printf '#!/bin/sh\necho "$*" >>"%s/commands"\ncat >"%s/typed"\n' "$room" "$room" >"$room/bin/rclone"
chmod +x "$room/bin/rclone"
if BACKUP_PASSWORD=the-copy-password PATH="$room/bin:$PATH" \
  "$BASH" "$(dirname "$0")/db/backup.sh" check-time nonsense </dev/null >/dev/null 2>&1; then exit 1; fi
if grep -q the-copy-password "$room/commands"; then echo 'the backup password is in a command' >&2 && exit 1; fi
grep -qx the-copy-password "$room/typed"
echo 'ok: recovery results, photo inventory and failure signals'
