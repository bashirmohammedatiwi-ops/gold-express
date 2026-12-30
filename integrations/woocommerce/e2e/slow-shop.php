<?php
// متجر Playwright المحلي فقط. لا يدخل هذا الملف في الإضافة التي ينزّلها التاجر.
if ( PHP_SAPI !== 'cli-server' ) {
	return;
}

// يبدأ وصول الصفحة قبل أن يكتب WordPress شريط الإدارة.
if ( '/wp-admin/' === $_SERVER['REQUEST_URI'] || 'wc-admin' === ( $_GET['page'] ?? '' ) ) {
	add_action(
		'in_admin_header',
		static function () {
			wp_ob_end_flush_all();
			flush();
			sleep( 7 );
		},
		-1
	);
}

// يرسل WordPress الصفحة عند الأولوية 1 ويحفظ WooCommerce الجلسة عند 20.
if ( 'POST' === $_SERVER['REQUEST_METHOD'] && '/product/shirt/' === $_SERVER['REQUEST_URI'] ) {
	add_action( 'shutdown', static fn() => usleep( 2600000 ), 19 );
}
