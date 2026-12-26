<?php
/**
 * Plugin Name: Dahab Express for WooCommerce
 * Description: Your orders become shipments, their status comes back to the order, and the customer sees the right delivery fee at checkout.
 * Version: 1.0.0
 * Author: Dahab Express
 * Update URI: http://localhost:3000/woocommerce
 * Text Domain: dahab-express
 * Domain Path: /languages
 * Requires Plugins: woocommerce
 * Requires at least: 6.7
 * Requires PHP: 8.1
 * WC requires at least: 9.0
 * WC tested up to: 11.4
 *
 * @package DahabExpress
 */

defined( 'ABSPATH' ) || exit;

define( 'DAHAB_EXPRESS_FILE', __FILE__ );
if ( ! defined( 'DAHAB_EXPRESS_SERVER' ) ) {
	// يكتبه سيرفرنا عند تنزيل الإضافة. ويُغيَّر من wp-config.php للتجربة وحدها.
	define( 'DAHAB_EXPRESS_SERVER', require __DIR__ . '/server.php' );
}

spl_autoload_register(
	static function ( string $name ): void {
		$prefix = 'DahabExpress\\';
		if ( str_starts_with( $name, $prefix ) ) {
			require __DIR__ . '/includes/' . substr( $name, strlen( $prefix ) ) . '.php';
		}
	}
);

add_action(
	'before_woocommerce_init',
	static function (): void {
		foreach ( array( 'custom_order_tables', 'cart_checkout_blocks' ) as $feature ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( $feature, DAHAB_EXPRESS_FILE );
		}
	}
);
add_action( 'woocommerce_loaded', array( DahabExpress\Plugin::class, 'start' ) );
register_deactivation_hook( __FILE__, array( DahabExpress\Plugin::class, 'stop' ) );
