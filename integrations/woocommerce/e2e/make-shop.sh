#!/usr/bin/env bash
# متجر ووكومرس كامل للتجربة، بلا الإضافة. يُعاد من الصفر في كل مرة: المجلد وقاعدته يُمسحان.
#   DB_HOST=127.0.0.1:3306 DB_USER=root DB_PASSWORD=… e2e/make-shop.sh /tmp/dahab-shop
set -euo pipefail

folder=${1:?"اكتب مجلد المتجر"}
marker="$folder/.dahab-test-shop"
wordpress=7.2
woocommerce=11.4.1
here=$(cd "$(dirname "$0")/.." && pwd)
export WP_CLI_ALLOW_ROOT=1

if [ -e "$folder" ] && [ ! -e "$marker" ]; then
  echo "$folder موجود وليس متجر تجربة، فلا يُمسح" >&2
  exit 1
fi
rm -rf "$folder"
mkdir -p "$folder"
touch "$marker"

curl -fsSL "https://codeload.github.com/WordPress/WordPress/tar.gz/refs/tags/$wordpress" |
  tar -xz -C "$folder" --strip-components=1
curl -fsSL -o "$folder/woocommerce.zip" \
  "https://github.com/woocommerce/woocommerce/releases/download/$woocommerce/woocommerce.zip"
unzip -q "$folder/woocommerce.zip" -d "$folder/wp-content/plugins"
rm "$folder/woocommerce.zip"

wp() {
  php -d memory_limit=1G -d display_errors=0 "$here/vendor/wp-cli/wp-cli/php/boot-fs.php" --path="$folder" --quiet "$@"
}
wp config create --dbname=dahab_shop --dbuser="${DB_USER:-root}" --dbpass="${DB_PASSWORD:-}" \
  --dbhost="${DB_HOST:-127.0.0.1}" --skip-check
wp config set DAHAB_EXPRESS_SERVER "${DAHAB_SERVER:-http://localhost:4100}"
wp db reset --yes
wp core install --url=http://localhost:8090 --title="متجر الواحة" --skip-email \
  --admin_user=admin --admin_password=shop-demo-2026 --admin_email=shop@example.com
wp rewrite structure "/%postname%/"
wp plugin activate woocommerce
wp option update woocommerce_currency IQD
wp option update woocommerce_price_num_decimals 0
wp option update woocommerce_default_country IQ:BAGHDAD
wp option update woocommerce_coming_soon no
wp option update woocommerce_custom_orders_table_enabled yes
wp option update woocommerce_cod_settings '{"enabled":"yes","title":"الدفع عند الاستلام"}' --format=json
wp option update woocommerce_onboarding_profile '{"skipped":true}' --format=json
wp wc product create --user=admin --name="قميص قطن" --slug=shirt --regular_price=40000 --type=simple
# صفحة الدفع القديمة، لمتاجر لم تنتقل إلى الجديدة
wp post create --post_type=page --post_status=publish --post_title="الدفع" --post_name=old-checkout \
  --post_content="[woocommerce_checkout]"

# لإعادة اختبار السباق بين ظهور الصفحة واكتمال الطلب على متجر التجربة وحده.
if [[ ${SLOW_SHOP:-0} == 1 ]]; then
  mkdir -p "$folder/wp-content/mu-plugins"
  cp "$here/e2e/slow-shop.php" "$folder/wp-content/mu-plugins/"
fi
