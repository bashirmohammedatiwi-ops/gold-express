<?php
/**
 * حُذفت الإضافة: يذهب المفتاح وإعداداتها. وأرقام الشحنات تبقى مع الطلبات، فهي من سجل المتجر.
 *
 * @package DahabExpress
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'woocommerce_dahab_express_settings' );
delete_option( 'dahab_express_connection' );
delete_option( 'dahab_express_fees' );
delete_option( 'dahab_express_cursor' );
