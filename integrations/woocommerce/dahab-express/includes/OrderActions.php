<?php
/**
 * ما يفعله الموظف بيده: يرسل طلباً أو يحدّث شحنته أو يلغيها أو يطبع ملصقها.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class OrderActions {
	private const ACTION = 'dahab_express_order';
	private const LABELS = 'dahab_express_labels';
	private const RETRY  = 'dahab_express_retry';
	public const STEPS   = array( 'send', 'update', 'cancel' );
	private const NOTICE = 'dahab_express_notice_';
	/** حد السيرفر في ملف واحد. */
	public const MOST_LABELS = 100;

	public static function register(): void {
		add_action( 'admin_post_' . self::ACTION, array( self::class, 'run' ) );
		add_action( 'admin_post_' . self::LABELS, array( self::class, 'print_labels' ) );
		add_action( 'admin_post_' . self::RETRY, array( self::class, 'retry_all' ) );
		add_action( 'admin_notices', array( self::class, 'show_notice' ) );
	}

	/** @param array<string, string|int> $with ما يحتاجه العمل. */
	private static function url( string $action, array $with = array() ): string {
		return wp_nonce_url(
			add_query_arg(
				array(
					'action' => $action,
					...$with,
				),
				admin_url( 'admin-post.php' )
			),
			$action
		);
	}

	public static function step_url( string $step, int $order_id ): string {
		return self::url(
			self::ACTION,
			array(
				'step'  => $step,
				'order' => $order_id,
			)
		);
	}

	/** @param int[] $order_ids طلبات لها شحنات. */
	public static function labels_url( array $order_ids ): string {
		return html_entity_decode( self::url( self::LABELS, array( 'orders' => implode( ',', $order_ids ) ) ) );
	}

	public static function retry_url(): string {
		return self::url( self::RETRY );
	}

	private static function check( string $action ): void {
		check_admin_referer( $action );
		if ( ! current_user_can( 'edit_shop_orders' ) ) {
			wp_die( esc_html__( 'You are not allowed to do this.', 'dahab-express' ), '', array( 'response' => 403 ) );
		}
	}

	public static function run(): void {
		self::check( self::ACTION );
		$step  = sanitize_key( $_GET['step'] ?? '' ); // phpcs:ignore WordPress.Security.NonceVerification -- فُحص في check.
		$order = wc_get_order( absint( $_GET['order'] ?? 0 ) ); // phpcs:ignore WordPress.Security.NonceVerification
		if ( ! $order instanceof \WC_Order || ! in_array( $step, self::STEPS, true ) ) {
			wp_die( esc_html__( 'Order not found.', 'dahab-express' ), '', array( 'response' => 404 ) );
		}
		try {
			match ( $step ) {
				'send' => Sender::send( $order ),
				'update' => Sender::update( $order ),
				'cancel' => Sender::cancel( $order ),
			};
			$number = ( new Shipment( $order ) )->number();
			/* translators: %s: shipment number */
			self::remember( 'success', sprintf( __( 'Shipment %s is up to date.', 'dahab-express' ), $number ) );
		} catch ( ApiError $error ) {
			self::remember( 'error', $error->getMessage() );
		}
		wp_safe_redirect( $order->get_edit_order_url() );
		exit;
	}

	/** الملف يمر من سيرفر المتجر، فلا يصل المفتاح إلى المتصفح. */
	public static function print_labels(): void {
		self::check( self::LABELS );
		$ids     = array_map( 'absint', explode( ',', sanitize_text_field( wp_unslash( $_GET['orders'] ?? '' ) ) ) ); // phpcs:ignore WordPress.Security.NonceVerification
		$numbers = array();
		foreach ( array_slice( $ids, 0, self::MOST_LABELS ) as $id ) {
			$order = wc_get_order( $id );
			if ( $order instanceof \WC_Order && ( new Shipment( $order ) )->is_open() ) {
				$numbers[] = ( new Shipment( $order ) )->number();
			}
		}
		try {
			if ( ! $numbers ) {
				throw new ApiError( 'no_shipments', __( 'None of these orders has an open shipment to print.', 'dahab-express' ), 422 );
			}
			$file = Api::saved()->file( 'labels', array( 'numbers' => implode( ',', $numbers ) ) );
		} catch ( ApiError $error ) {
			wp_die( esc_html( $error->getMessage() ), '', array( 'back_link' => true ) );
		}
		nocache_headers();
		header( 'Content-Type: application/pdf' );
		header( 'Content-Disposition: inline; filename="labels.pdf"' );
		echo $file; // phpcs:ignore WordPress.Security.EscapeOutput -- ملف PDF كما وصل.
		exit;
	}

	public static function retry_all(): void {
		self::check( self::RETRY );
		foreach ( OrdersList::unsent() as $order ) {
			Sender::queue( $order );
		}
		self::remember( 'success', __( 'Sending again. Refresh the page in a minute.', 'dahab-express' ) );
		wp_safe_redirect( wp_get_referer() ?: admin_url() );
		exit;
	}

	/** لمن ضغط وحده، وبعد أن تُحمَّل صفحته من جديد. */
	public static function remember( string $type, string $text ): void {
		set_transient( self::NOTICE . get_current_user_id(), array( $type, $text ), MINUTE_IN_SECONDS );
	}

	public static function show_notice(): void {
		$name  = self::NOTICE . get_current_user_id();
		$saved = get_transient( $name );
		if ( is_array( $saved ) ) {
			delete_transient( $name );
			wp_admin_notice(
				esc_html( Sender::said( $saved[1] ) ),
				array(
					'type'        => $saved[0],
					'dismissible' => true,
				)
			);
		}
	}
}
