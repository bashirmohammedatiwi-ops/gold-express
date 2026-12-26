# إضافة WooCommerce

يركّبها صاحب المتجر بنفسه: ينزّل ملفها من دليل الربط، ويلصق مفتاحاً من تطبيق التاجر. بعدها تصير طلباته شحنات، ويرى زبونه أجرة منطقته، ويكتمل الطلب عند تسليمه.

| المجلد          | ما فيه                                                          |
| --------------- | --------------------------------------------------------------- |
| `dahab-express` | الإضافة كما تنزل. لا يدخل ملفها شيء من خارجه                      |
| `tests`         | PHPUnit داخل متجر ووكومرس حقيقي، وسيرفرنا وحده مقلّد             |
| `e2e`           | متجر كامل أمام سيرفرنا الحقيقي في المتصفح، من الرفع إلى التسليم |

## كيف تعمل

- `Connection` تفحص المفتاح وتسجل عنوان الإشعارات. وإذا لم نصل إلى المتجر تقرأ `Events` الأحداث بنفسها.
- `Sender` يرسل الطلب من طابور Action Scheduler، لا من صفحة الزبون. ما لم يصل يُعاد ست مرات، ثم يظهر السبب في صفحة الطلبات. ورقم الطلب هو `reference`، فالإعادة لا تكرر شحنة.
- `Fees` جدول الأجور محفوظ في المتجر، و`ShippingMethod` يقرأ منه.
- `Shipment` كل ما نعرفه عن شحنة الطلب، محفوظ معه.
- `Updates` النسخة الجديدة من سيرفرنا. `server.php` فيه عنوانه، ويكتبه السيرفر عند التنزيل. في التجربة يحل محله الثابت `DAHAB_EXPRESS_SERVER`.

## الفحص

تحتاج PHP 8.1 أو أحدث مع `mysqli`، وComposer، وقاعدة MariaDB أو MySQL.

```bash
composer install
composer check                                      # قواعد WordPress وPHPStan
DB_HOST=127.0.0.1:3306 DB_USER=root DB_PASSWORD=devpass e2e/make-shop.sh /tmp/dahab-shop
SHOP_DIR=/tmp/dahab-shop pnpm --filter @dahab/woocommerce-e2e test:e2e
```

`make-shop.sh` يمسح مجلد المتجر وقاعدته `dahab_shop` ويبنيهما من جديد، والرحلة تحتاج متجراً جديداً في كل مرة. ثم PHPUnit بعدها لا قبلها: الرحلة هي التي ترفع الإضافة وتفعّلها، وينتهي معها طابور ووكومرس الأول. وهو يحتاج الإضافة نفسها في المتجر لا نسخة منها:

```bash
ln -s "$PWD/dahab-express" /tmp/dahab-shop/wp-content/plugins/dahab-express
SHOP_DIR=/tmp/dahab-shop composer test
```

## النصوص

النص الأصلي بالإنكليزية كما في WordPress، والعربي في `languages/dahab-express-ar.po`. بعد تغييره: `composer texts`. واختبار `TextsTest` يكشف نصاً بلا ترجمة.
