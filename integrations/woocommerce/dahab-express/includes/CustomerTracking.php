<?php
/**
 * رابط التتبع للزبون: في صفحة طلبه، وفي ما يصله من بريد عن الطلب.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class CustomerTracking {
	public static function register(): void {
		add_action( 'woocommerce_order_details_after_order_table', array( self::class, 'show' ) );
		add_action( 'woocommerce_email_after_order_table', array( self::class, 'write' ), 10, 3 );
	}

	/** الشحنة التجريبية لا صفحة لها. */
	private static function url( \WC_Order $order ): string {
		$shipment = new Shipment( $order );
		return $shipment->exists() && ! $shipment->is_test() ? $shipment->tracking_url() : '';
	}

	public static function show( \WC_Order $order ): void {
		$url = self::url( $order );
		if ( '' !== $url ) {
			printf( '<p><a href="%s">%s</a></p>', esc_url( $url ), esc_html__( 'Follow your delivery', 'dahab-express' ) );
		}
	}

	/**
	 * @param \WC_Order $order     الطلب.
	 * @param bool      $for_admin بريد لصاحب المتجر.
	 * @param bool      $is_plain  بلا تنسيق.
	 */
	public static function write( $order, $for_admin, $is_plain ): void {
		$url = $for_admin ? '' : self::url( $order );
		if ( '' !== $url && $is_plain ) {
			echo esc_html__( 'Follow your delivery', 'dahab-express' ) . ': ' . esc_url_raw( $url ) . "\n\n";
		} elseif ( '' !== $url ) {
			self::show( $order );
		}
	}
}
