#!/usr/bin/env bash
# كلمة السر من بيئة الحاوية إلى الملف الذي يقرأه PgBouncer، ولا تدخل الصورة
set -euo pipefail
umask 077
printf '"dahab_app" "%s"\n' "$APP_PASSWORD" >/tmp/userlist.txt
exec pgbouncer /etc/pgbouncer/pgbouncer.ini
