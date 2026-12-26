<?php
/**
 * الاختبارات تعمل داخل متجر ووكومرس حقيقي، لا على نسخة مقلدة منه. SHOP_DIR مجلده: انظر README.
 *
 * @package DahabExpress
 */

$shop = getenv( 'SHOP_DIR' );
if ( ! $shop || ! is_file( $shop . '/wp-load.php' ) ) {
	exit( "SHOP_DIR ليس مجلد متجر ووردبريس. انظر integrations/woocommerce/README.md\n" );
}
$_SERVER['HTTP_HOST'] = 'localhost:8090';
define( 'WP_ADMIN', true );
define( 'DISABLE_WP_CRON', true );
require $shop . '/wp-load.php';
// مهلة الطابور تُعدّ من أول العملية، وهي هنا الاختبارات كلها لا طلب واحد.
add_filter( 'action_scheduler_queue_runner_time_limit', static fn(): int => 10 * MINUTE_IN_SECONDS );
require ABSPATH . 'wp-admin/includes/admin.php';
require __DIR__ . '/FakeServer.php';
require __DIR__ . '/ShopTestCase.php';
