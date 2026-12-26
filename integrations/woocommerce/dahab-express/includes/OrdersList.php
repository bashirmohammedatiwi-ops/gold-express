<?php
/**
 * قائمة الطلبات: عمود الشحنة، والعمل على عدة طلبات معاً، وتنبيه بما لم يُرسل.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class OrdersList {
	private const COLUMN      = 'dahab_express';
	private const SEND        = 'dahab_express_send';
	private const LABELS      = 'dahab_express_labels';
	private const MOST_UNSENT = 100;

	/** ووكومرس يحفظ الطلبات في جدولها أو مع المقالات، ولكل قائمة أسماء خطافاتها. */
	public static function register(): void {
		foreach ( array( 'woocommerce_page_wc-orders', 'edit-shop_order' ) as $screen ) {
			add_filter( "manage_{$screen}_columns", array( self::class, 'add_column' ) );
			add_filter( "bulk_actions-{$screen}", array( self::class, 'add_bulk' ) );
			add_filter( "handle_bulk_actions-{$screen}", array( self::class, 'run_bulk' ), 10, 3 );
		}
		add_action( 'manage_woocommerce_page_wc-orders_custom_column', array( self::class, 'show_column' ), 10, 2 );
		add_action( 'manage_shop_order_posts_custom_column', array( self::class, 'show_column' ), 10, 2 );
		add_action( 'admin_notices', array( self::class, 'warn_unsent' ) );
	}

	/**
	 * @param array<string, string> $columns أعمدة القائمة.
	 * @return array<string, string>
	 */
	public static function add_column( array $columns ): array {
		return array(
			...$columns,
			self::COLUMN => __( 'Dahab Express', 'dahab-express' ),
		);
	}

	/**
	 * @param string        $column العمود.
	 * @param int|\WC_Order $shown  الطلب أو رقمه.
	 */
	public static function show_column( $column, $shown ): void {
		$order = self::COLUMN === $column ? wc_get_order( $shown ) : null;
		if ( ! $order instanceof \WC_Order ) {
			return;
		}
		$shipment = new Shipment( $order );
		if ( $shipment->is_left_from_test() ) {
			printf( '<span style="color:#996800">%s</span>', esc_html__( 'Sent for testing only', 'dahab-express' ) );
		} elseif ( $shipment->problem() ) {
			printf( '<span style="color:#b32d2e" title="%s">%s</span>', esc_attr( $shipment->problem() ), esc_html__( 'Not sent', 'dahab-express' ) );
		} elseif ( '' !== $shipment->number() ) {
			printf( '<span dir="ltr">%s</span><br>%s', esc_html( $shipment->number() ), esc_html( $shipment->status_text() ) );
		}
	}

	/**
	 * @param array<string, string> $actions ما في القائمة.
	 * @return array<string, string>
	 */
	public static function add_bulk( array $actions ): array {
		if ( ! Connection::exists() ) {
			return $actions;
		}
		return array(
			...$actions,
			self::SEND   => __( 'Send to Dahab Express', 'dahab-express' ),
			self::LABELS => __( 'Print Dahab Express labels', 'dahab-express' ),
		);
	}

	/**
	 * @param string $back   إلى أين نعود.
	 * @param string $action ما اختاره.
	 * @param int[]  $ids    الطلبات.
	 */
	public static function run_bulk( $back, $action, $ids ): string {
		if ( self::LABELS === $action ) {
			return OrderActions::labels_url( array_map( 'absint', $ids ) );
		}
		if ( self::SEND === $action ) {
			foreach ( $ids as $id ) {
				$order = wc_get_order( $id );
				if ( $order instanceof \WC_Order ) {
					Sender::queue( $order );
				}
			}
			OrderActions::remember( 'success', __( 'Sending. Refresh the page in a minute.', 'dahab-express' ) );
		}
		return $back;
	}

	/** @return \WC_Order[] طلبات حاولنا إرسالها ولم تُقبل. */
	public static function unsent(): array {
		return wc_get_orders(
			array(
				'limit'        => self::MOST_UNSENT,
				'status'       => array( 'processing', 'on-hold' ),
				'meta_key'     => Shipment::PROBLEM, // phpcs:ignore WordPress.DB.SlowDBQuery -- طلبات قليلة، في صفحة الطلبات وحدها.
				'meta_compare' => 'EXISTS',
			)
		);
	}

	/**
	 * أُرسلت للتجربة قبل المفتاح الحقيقي وما زالت تنتظر. لا تُرسل وحدها، فقد يكون بينها طلب جرّب به صاحبه.
	 *
	 * @return \WC_Order[]
	 */
	public static function left_from_test(): array {
		if ( ! Connection::exists() || Connection::is_test() ) {
			return array();
		}
		return wc_get_orders(
			array(
				'limit'        => self::MOST_UNSENT,
				'status'       => array( 'processing', 'on-hold' ),
				'meta_key'     => Shipment::NUMBER, // phpcs:ignore WordPress.DB.SlowDBQuery -- في صفحة الطلبات وحدها.
				'meta_value'   => '^' . Shipment::TEST, // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_compare' => 'REGEXP',
			)
		);
	}

	public static function warn_unsent(): void {
		$screen = get_current_screen();
		if ( ! $screen || ! in_array( $screen->id, array( 'woocommerce_page_wc-orders', 'edit-shop_order' ), true ) || isset( $_GET['id'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification -- قراءة فقط.
			return;
		}
		$again = sprintf( '<a href="%s">%s</a>', esc_url( OrderActions::retry_url() ), esc_html__( 'Send again', 'dahab-express' ) );
		self::warn( 'error', __( 'These orders did not reach Dahab Express:', 'dahab-express' ), self::unsent(), $again );
		self::warn(
			'warning',
			__( 'These orders were sent with the test key, so nobody will deliver them:', 'dahab-express' ),
			self::left_from_test(),
			esc_html__( 'Select the real ones and send them, and cancel the ones you only tried.', 'dahab-express' )
		);
	}

	/**
	 * @param \WC_Order[] $orders لا تنبيه بلا طلبات.
	 * @param string      $next   ما يفعله بها، HTML.
	 */
	private static function warn( string $type, string $title, array $orders, string $next ): void {
		if ( ! $orders ) {
			return;
		}
		$links = array_map(
			static fn( \WC_Order $order ): string => sprintf( '<a href="%s">%s</a>', esc_url( $order->get_edit_order_url() ), esc_html( '#' . $order->get_order_number() ) ),
			array_slice( $orders, 0, 10 )
		);
		wp_admin_notice(
			sprintf(
				'<strong>%s</strong> %s <br>%s',
				esc_html( $title ),
				implode( ' ', $links ) . ( count( $orders ) > count( $links ) ? ' …' : '' ),
				$next
			),
			array( 'type' => $type )
		);
	}
}
