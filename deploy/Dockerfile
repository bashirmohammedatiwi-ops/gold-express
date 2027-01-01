# صور من بناء واحد: api السيرفر، وweb لوحة التحكم، وgateway تطبيقا الهاتف في المتصفح ومعهما Caddy،
# وdb القاعدة ونسخها الاحتياطي، وهي للخادم الحقيقي وحده.
# لا يدخل أي منها سر ولا عنوان، فالصورة نفسها تعمل على أي خادم.

FROM node:26-bookworm-slim AS workspace
RUN npm install --global pnpm@12.30.1
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM workspace AS api
RUN pnpm install --prod --frozen-lockfile --filter "@dahab/api..."
COPY apps/api/migrations apps/api/migrations
COPY apps/api/src apps/api/src
# السيرفر يوزع إضافة WooCommerce من مجلدها
COPY integrations/woocommerce/dahab-express integrations/woocommerce/dahab-express
RUN install -d -o node -g node -m 700 /data
ENV NODE_ENV=production HOST=0.0.0.0 FILES_DIR=/data/files PHOTOS_DIR=/data/photos
USER node
WORKDIR /app/apps/api
CMD ["node", "src/main.ts"]

FROM workspace AS web-build
RUN pnpm install --frozen-lockfile --filter "@dahab/web..."
# اختبارات Playwright تعتمد على تجهيزات الخادم وتُفحص في المستودع الكامل.
COPY apps/web/next.config.ts apps/web/postcss.config.mjs apps/web/tsconfig.json apps/web/
COPY apps/web/src apps/web/src
COPY apps/web/public apps/web/public
RUN pnpm --filter @dahab/web build

FROM workspace AS web
RUN pnpm install --prod --frozen-lockfile --filter "@dahab/web..."
COPY apps/web/next.config.ts apps/web/
COPY apps/web/public apps/web/public
COPY --from=web-build --chown=node:node --exclude=cache /app/apps/web/.next apps/web/.next
ENV NODE_ENV=production
USER node
WORKDIR /app/apps/web
CMD ["node", "node_modules/next/dist/bin/next", "start", "--port", "3000"]

# فيها curl وgit وunzip وxz التي يحتاجها Flutter
FROM buildpack-deps:bookworm AS flutter
ARG FLUTTER=3.50.4
ARG FLUTTER_SHA256=42e2c5ae1fb14b1653570b17d5f7b30d11cc3fb412d03e695ef8150bb8abf468
RUN curl --fail --silent --show-error --output /opt/flutter.tar.xz \
    "https://storage.googleapis.com/flutter_infra_release/releases/stable/linux/flutter_linux_$FLUTTER-stable.tar.xz" \
  && echo "$FLUTTER_SHA256  /opt/flutter.tar.xz" | sha256sum --check \
  && tar --extract --file /opt/flutter.tar.xz --directory /opt --no-same-owner
ENV PATH=/opt/flutter/bin:$PATH
WORKDIR /mobile
COPY mobile .
# نسخة التدريب تُبنى وحدها: شريط فوق كل شاشة، ولا تعمل إلا أمام سيرفر تدريب
ARG TRAINING=false
ARG BUILD=1
RUN set -e; for app in merchant courier; do \
    cd "/mobile/$app"; \
    flutter build web --release --no-web-resources-cdn --no-wasm-dry-run \
      --build-number="$BUILD" --dart-define="BUILD=$BUILD" --dart-define="TRAINING=$TRAINING"; \
  done

FROM caddy:2-alpine AS gateway
COPY --from=flutter /mobile/merchant/build/web /srv/merchant
COPY --from=flutter /mobile/courier/build/web /srv/courier

FROM postgres:18 AS db
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ca-certificates pgbackrest pgbouncer \
  && rm -rf /var/lib/apt/lists/* \
  && install --directory --owner postgres --mode 700 /var/spool/pgbackrest
COPY --from=rclone/rclone:1 /usr/local/bin/rclone /usr/local/bin/
COPY deploy/production/db/pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
COPY deploy/production/db/pgbouncer.ini /etc/pgbouncer/pgbouncer.ini
COPY deploy/production/db/backup.sh deploy/production/db/pooler.sh deploy/production/db/verify-restored.sql /usr/local/bin/
COPY deploy/production/db/pgbackrest.sh /usr/local/bin/pgbackrest
# القرص الجديد يأخذ صاحبه من هنا: النسخ التي تبقى على الخادم
RUN install --directory --owner postgres --mode 755 /copies && install --directory --owner postgres --mode 750 /copies/database
