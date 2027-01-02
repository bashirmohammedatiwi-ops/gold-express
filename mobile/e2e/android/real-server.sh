#!/usr/bin/env bash
# سيرفر كما يُنصّب عند الشركة أول يوم: قاعدة فارغة، بلا شركة رسائل ولا رموز، وفيه مدير واحد. على 4200، بجانب نسخة التدريب.
# يطبع كلمة المدير المؤقتة في $ADMIN_FILE ليقرأها real.spec.ts
set -euo pipefail
cd "$(dirname "$0")/../../.."
owner=${OWNER_URL:-postgres://postgres:devpass@localhost:5432}
app=${APP_URL_BASE:-postgres://dahab_app:devapp@localhost:5432}
export NODE_ENV=production TRAINING=false ASSISTANT=off MESSAGES=off SIGN_IN_CODES=off PORT=4200
export WEB_ORIGIN=http://localhost:3200 DATABASE_URL=$app/dahab_real MIGRATION_DATABASE_URL=$owner/dahab_real
export FILES_DIR=/tmp/dahab-real/files PHOTOS_DIR=/tmp/dahab-real/photos
SECRETS_KEY=$(openssl rand -base64 32)
export SECRETS_KEY
psql "$owner/postgres" --quiet --command 'create database dahab_real'
cd apps/api
node src/cli/migrate.ts
node src/cli/create-admin.ts "مدير الشركة" "$ADMIN_PHONE" | sed -n 's/^temporary password.*: //p' >"$ADMIN_FILE"
nohup node src/main.ts >"$SERVER_LOG" 2>&1 &
curl --retry 30 --retry-delay 1 --retry-all-errors --fail --silent "http://localhost:$PORT/api/health"
