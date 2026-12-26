<?php
/**
 * الشحنة في صفحة الطلب: حالها، وما يستطيعه الموظف الآن.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class OrderPanel {
	public static function register(): void {
		add_action( 'add_meta_boxes', array( self::class, 'add' ) );
	}

	public static function add(): void {
		add_meta_box( 'dahab-express', __( 'Dahab Express', 'dahab-express' ), array( self::class, 'show' ), wc_get_page_screen_id( 'shop-order' ), 'side', 'high' );
	}

	/** @param \WP_Post|\WC_Order $shown ووكومرس يحفظ الطلبات في جدولها أو مع المقالات. */
	public static function show( $shown ): void {
		$order = $shown instanceof \WC_Order ? $shown : wc_get_order( $shown->ID );
		if ( ! $order instanceof \WC_Order || 'auto-draft' === $order->get_status() ) {
			self::line( __( 'Save the order first, then send it.', 'dahab-express' ) );
		} elseif ( ! Connection::exists() ) {
			self::link( Settings::page_url(), __( 'Paste your key to connect', 'dahab-express' ) );
		} else {
			self::show_shipment( $order, new Shipment( $order ) );
		}
	}

	private static function show_shipment( \WC_Order $order, Shipment $shipment ): void {
		if ( $shipment->problem() ) {
			self::line( $shipment->problem(), 'color:#b32d2e' );
		}
		if ( $shipment->is_left_from_test() ) {
			self::line( __( 'This order was sent with the test key, so nobody will deliver it.', 'dahab-express' ), 'color:#996800' );
		}
		if ( ! $shipment->exists() ) {
			self::line( self::before_sending( $order ) );
			self::button( 'send', $order, __( 'Send to Dahab Express', 'dahab-express' ), true );
			return;
		}
		$heading = $shipment->number() . ( $shipment->is_test() ? ' · ' . __( 'test', 'dahab-express' ) : '' );
		printf( '<p><strong dir="ltr">%s</strong><br>%s</p>', esc_html( $heading ), esc_html( $shipment->status_text() ) );
		self::line( self::money_of( $shipment ) );
		if ( $shipment->is_behind() ) {
			self::line( __( 'The order changed after it was sent.', 'dahab-express' ), 'color:#996800' );
			self::button( 'update', $order, __( 'Update the shipment', 'dahab-express' ), true );
		}
		if ( $shipment->is_open() ) {
			self::link( OrderActions::labels_url( array( $order->get_id() ) ), __( 'Print the label', 'dahab-express' ), true );
		}
		if ( ! $shipment->is_test() ) {
			self::link( $shipment->tracking_url(), __( 'Tracking page', 'dahab-express' ), true );
		}
		if ( $shipment->is_new() ) {
			self::button( 'cancel', $order, __( 'Cancel the shipment', 'dahab-express' ), false );
		}
	}

	private static function before_sending( \WC_Order $order ): string {
		$amount = OrderData::cod_amount( $order );
		if ( 0 === $amount ) {
			/* translators: %s: payment method */
			return sprintf( __( 'Paid by %s. The courier collects nothing.', 'dahab-express' ), $order->get_payment_method_title() );
		}
		/* translators: %s: amount */
		return sprintf( __( 'The courier will collect %s.', 'dahab-express' ), Money::text( $amount ) );
	}

	private static function money_of( Shipment $shipment ): string {
		/* translators: %s: amount */
		$lines = array( sprintf( __( 'To collect: %s', 'dahab-express' ), Money::text( $shipment->cod_amount() ) ) );
		if ( null !== $shipment->fee() ) {
			/* translators: %s: amount */
			$lines[] = sprintf( __( 'Your fee: %s', 'dahab-express' ), Money::text( $shipment->fee() ) );
		}
		return implode( ' · ', $lines );
	}

	private static function line( string $text, string $style = '' ): void {
		printf( '<p style="%s">%s</p>', esc_attr( $style ), esc_html( $text ) );
	}

	private static function link( string $url, string $text, bool $opens_tab = false ): void {
		printf( '<p><a href="%s"%s>%s</a></p>', esc_url( $url ), $opens_tab ? ' target="_blank" rel="noopener"' : '', esc_html( $text ) );
	}

	private static function button( string $step, \WC_Order $order, string $text, bool $is_main ): void {
		printf(
			'<p><a class="button%s" href="%s">%s</a></p>',
			$is_main ? ' button-primary' : '',
			esc_url( OrderActions::step_url( $step, $order->get_id() ) ),
			esc_html( $text )
		);
	}
}
