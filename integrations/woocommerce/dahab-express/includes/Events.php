<?php
/**
 * أخبار الشحنات: تصلنا موقعة لحظة حدوثها، ونسأل عنها كل مدة أيضاً، فلا يضيع خبر إذا توقف الموقع.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Events {
	private const READ       = 'dahab_express_read_events';
	private const CURSOR     = 'dahab_express_cursor';
	private const PAGES      = 10;
	private const LATE_AFTER = 5 * MINUTE_IN_SECONDS;

	public static function register(): void {
		add_action( 'rest_api_init', array( self::class, 'add_route' ) );
		add_action( self::READ, array( self::class, 'read' ) );
	}

	public static function url(): string {
		return rest_url( 'dahab-express/v1/events' );
	}

	/** من تصله الإشعارات يسأل كل ساعة للاطمئنان. ومن لا تصله يسأل كل خمس دقائق. */
	public static function schedule( bool $is_told ): void {
		$every = $is_told ? HOUR_IN_SECONDS : 5 * MINUTE_IN_SECONDS;
		$other = $is_told ? 5 * MINUTE_IN_SECONDS : HOUR_IN_SECONDS;
		as_unschedule_all_actions( self::READ, array( $other ), Plugin::GROUP );
		as_schedule_recurring_action( time() + $every, $every, self::READ, array( $every ), Plugin::GROUP, true );
	}

	public static function forget(): void {
		delete_option( self::CURSOR );
	}

	public static function add_route(): void {
		register_rest_route(
			'dahab-express/v1',
			'/events',
			array(
				'methods'             => 'POST',
				// التوقيع هو الإذن.
				'permission_callback' => array( self::class, 'is_signed' ),
				'callback'            => static function ( \WP_REST_Request $request ): \WP_REST_Response {
					$event = $request->get_json_params();
					self::apply( $event );
					return new \WP_REST_Response( null, 204 );
				},
			)
		);
	}

	/** معيار Standard Webhooks: توقيع على الرقم والوقت والجسم كما وصل. */
	public static function is_signed( \WP_REST_Request $request ): bool {
		$secret = Connection::secret();
		$time   = (string) $request->get_header( 'webhook-timestamp' );
		if ( '' === $secret || abs( time() - (int) $time ) > self::LATE_AFTER ) {
			return false;
		}
		// phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions -- السر والتوقيع مكتوبان بـbase64 في المعيار.
		$key      = (string) base64_decode( substr( $secret, strlen( 'whsec_' ) ), true );
		$signed   = $request->get_header( 'webhook-id' ) . '.' . $time . '.' . $request->get_body();
		$expected = 'v1,' . base64_encode( hash_hmac( 'sha256', $signed, $key, true ) ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions
		foreach ( explode( ' ', (string) $request->get_header( 'webhook-signature' ) ) as $signature ) {
			if ( hash_equals( $expected, $signature ) ) {
				return true;
			}
		}
		return false;
	}

	public static function read(): void {
		try {
			if ( Connection::exists() ) {
				self::read_pages();
			}
		} catch ( ApiError ) {
			// العلامة باقية، فيُقرأ ما فات في المرة القادمة.
			return;
		}
	}

	/** @throws ApiError إذا لم يصل. */
	private static function read_pages(): void {
		for ( $page = 0; $page < self::PAGES; $page++ ) {
			$after  = (string) get_option( self::CURSOR, '' );
			$answer = Api::saved()->get( 'events', '' === $after ? array() : array( 'after' => $after ) );
			foreach ( $answer['items'] as $event ) {
				self::apply( $event );
			}
			update_option( self::CURSOR, (string) $answer['next'], false );
			if ( ! $answer['has_more'] ) {
				return;
			}
		}
	}

	/** @param array<string, mixed> $event حدث واحد. ما لا يخص شحنة من هذا المتجر يُترك. */
	private static function apply( array $event ): void {
		$type = (string) $event['type'];
		$news = $event['data'];
		if ( ! str_starts_with( $type, 'shipment.' ) ) {
			return;
		}
		// أخذ الزبون بعضها، وما رجع صار شحنة وحده. خبره يُكتب على الطلب نفسه.
		$is_rest = isset( $news['part_of'] );
		$order   = Shipment::order_of( (string) ( $is_rest ? $news['part_of'] : $news['number'] ) );
		if ( ! $order ) {
			return;
		}
		if ( $is_rest ) {
			self::note_rest( $order, $news );
			return;
		}
		$shipment = new Shipment( $order );
		if ( (int) $event['id'] <= $shipment->last_event() ) {
			return;
		}
		$shipment->follow( (int) $event['id'], $news );
		self::move_order( $order, $type, Sender::said( self::text_of( $type, $shipment ) ) );
	}

	/** @param array<string, mixed> $news ما رجع من شحنة أخذ الزبون بعضها. */
	private static function note_rest( \WC_Order $order, array $news ): void {
		/* translators: 1: shipment number, 2: status */
		$text = sprintf( __( 'What the customer sent back is shipment %1$s: %2$s', 'dahab-express' ), $news['number'], $news['status_text'] );
		$note = Sender::said( $text );
		foreach ( wc_get_order_notes( array( 'order_id' => $order->get_id() ) ) as $old ) {
			if ( $old->content === $note ) {
				return;
			}
		}
		$order->add_order_note( $note );
	}

	private static function text_of( string $type, Shipment $shipment ): string {
		if ( 'shipment.partially_delivered' === $type ) {
			/* translators: %s: amount */
			return sprintf( __( 'The customer kept a part of the order and paid %s. The rest is coming back to you.', 'dahab-express' ), Money::text( $shipment->cod_amount() ) );
		}
		return $shipment->status_text();
	}

	/** حال الطلب يتبع شحنته كما اختار صاحب المتجر، وما عدا ذلك ملاحظة. */
	private static function move_order( \WC_Order $order, string $type, string $note ): void {
		$to = match ( $type ) {
			'shipment.delivered' => Settings::completes_delivered() && $order->has_status( array( 'processing', 'on-hold' ) ) ? 'completed' : '',
			// سُجّل التسليم خطأً: يعود الطلب مفتوحاً.
			'shipment.delivery_cancelled' => Settings::completes_delivered() && $order->has_status( 'completed' ) ? 'processing' : '',
			'shipment.returned' => Settings::returned_status(),
			default => '',
		};
		if ( '' === $to || $order->has_status( $to ) ) {
			$order->add_order_note( $note );
			return;
		}
		$order->update_status( $to, $note );
	}
}
