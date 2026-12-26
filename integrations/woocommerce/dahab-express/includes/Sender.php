<?php
/**
 * من الطلب إلى الشحنة. يعمل في الخلفية، فلا ينتظرنا الزبون عند الشراء، ويعيد ما لم يصل.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Sender {
	private const SEND   = 'dahab_express_send';
	private const CANCEL = 'dahab_express_cancel';
	/** دقائق الانتظار بعد كل محاولة لم تصل. بعدها يبقى الطلب في قائمة ما لم يُرسل. */
	private const WAITS = array( 1, 5, 15, 60, 180, 360 );
	/** طلب لم يعد له زبون ينتظره. */
	private const GIVEN_UP = array( 'cancelled', 'refunded', 'failed', 'trash' );

	public static function register(): void {
		add_action( 'woocommerce_order_status_processing', array( self::class, 'on_ready' ) );
		add_action( 'woocommerce_order_status_cancelled', array( self::class, 'on_cancelled' ) );
		add_action( self::SEND, array( self::class, 'send_waiting' ), 10, 2 );
		add_action( self::CANCEL, array( self::class, 'cancel_waiting' ), 10, 2 );
	}

	/** أكد الزبون طلبه أو دفعه. */
	public static function on_ready( int $id ): void {
		$order = wc_get_order( $id );
		if ( Settings::sends_alone() && Connection::exists() && $order instanceof \WC_Order && OrderData::needs_delivery( $order ) ) {
			self::queue( $order );
		}
	}

	public static function on_cancelled( int $id ): void {
		$order = wc_get_order( $id );
		if ( ! $order instanceof \WC_Order ) {
			return;
		}
		$shipment = new Shipment( $order );
		if ( $shipment->is_open() || $shipment->unanswered() ) {
			as_enqueue_async_action( self::CANCEL, array( $id, 0 ), Plugin::GROUP, true );
		}
	}

	public static function queue( \WC_Order $order ): void {
		if ( ! ( new Shipment( $order ) )->exists() ) {
			as_enqueue_async_action( self::SEND, array( $order->get_id(), 0 ), Plugin::GROUP, true );
		}
	}

	public static function send_waiting( int $id, int $tried ): void {
		$order = wc_get_order( $id );
		if ( ! $order instanceof \WC_Order ) {
			return;
		}
		$work = match ( true ) {
			! $order->has_status( self::GIVEN_UP ) => 'send',
			// ربما أُنشئت شحنته قبل أن يتراجع.
			$order->has_status( 'cancelled' ) => 'cancel',
			default => 'find_lost',
		};
		self::or_later( self::SEND, $order, $tried, array( self::class, $work ) );
	}

	public static function cancel_waiting( int $id, int $tried ): void {
		$order = wc_get_order( $id );
		// أُعيد فتح الطلب قبل أن نصل إليه.
		if ( $order instanceof \WC_Order && $order->has_status( 'cancelled' ) ) {
			self::or_later( self::CANCEL, $order, $tried, array( self::class, 'cancel' ) );
		}
	}

	/** @param callable(\WC_Order): mixed $work ما يُعاد إذا لم يصل. */
	private static function or_later( string $action, \WC_Order $order, int $tried, callable $work ): void {
		try {
			$work( $order );
		} catch ( ApiError $error ) {
			$wait = $error->may_pass() ? ( self::WAITS[ $tried ] ?? null ) : null;
			if ( null !== $wait ) {
				as_schedule_single_action( time() + $wait * MINUTE_IN_SECONDS, $action, array( $order->get_id(), $tried + 1 ), Plugin::GROUP );
				return;
			}
			( new Shipment( $order ) )->complain( $error->getMessage() );
			$order->add_order_note( self::said( $error->getMessage() ) );
		}
	}

	/** @throws ApiError إذا رُفضت أو لم تصل. */
	public static function send( \WC_Order $order ): void {
		if ( ( new Shipment( $order ) )->exists() ) {
			return;
		}
		$shipment = self::find_lost( $order );
		if ( $shipment->exists() ) {
			if ( $shipment->is_behind() ) {
				self::update( $order );
			}
			return;
		}
		if ( 'IQD' !== $order->get_currency() ) {
			throw new ApiError( 'currency', __( 'We collect in Iraqi dinars, and this order is in another currency.', 'dahab-express' ), 422 );
		}
		$sent = array_filter(
			array(
				...OrderData::changeable( $order ),
				'reference' => OrderData::reference( $order, $shipment->sent_before() ),
				'store_id'  => Settings::store_id(),
			),
			static fn( mixed $value ): bool => null !== $value
		);
		$shipment->ask( $sent );
		try {
			$answer = Api::saved()->call( 'POST', 'shipments', $sent );
			if ( in_array( 'already_exists', array_column( $answer['warnings'], 'code' ), true ) ) {
				self::assert_ours( $answer, $sent );
			}
		} catch ( ApiError $error ) {
			if ( ! $error->may_pass() ) {
				$shipment->forget_ask();
			}
			throw $error;
		}
		$shipment->save( $answer );
		$order->add_order_note( self::said( self::sent_note( $answer ) ) );
	}

	/**
	 * انقطع الاتصال قبل أن يصلنا جواب الإرسال: نبحث عن شحنته برقمه ونربطها بالطلب، ولو تغيّر بعدها أو أُلغي.
	 *
	 * @throws ApiError إذا لم يصل السؤال، أو كان الرقم لطلب آخر.
	 */
	public static function find_lost( \WC_Order $order ): Shipment {
		$shipment = new Shipment( $order );
		$asked    = $shipment->unanswered();
		if ( ! $asked ) {
			return $shipment;
		}
		$sent = $asked['sent'];
		$same = Api::saved()->get( 'shipments', array( 'reference' => $sent['reference'] ) )['items'] ?? array();
		// لمتجر آخر في الحساب نفسه أن يكون له الرقم ذاته.
		$here  = static fn( array $one ): bool => ! isset( $sent['store_id'] ) || $one['store_id'] === $sent['store_id'];
		$found = current( array_filter( $same, $here ) );
		if ( ! $found ) {
			return $shipment;
		}
		self::assert_ours( $found, $sent );
		$shipment->save( $found, $asked['print'] );
		$order->add_order_note( self::said( self::sent_note( $found ) ) );
		return $shipment;
	}

	/**
	 * رقم أُرسل من قبل تعود شحنته الأولى. هي لنا إذا انقطع الاتصال قبل أن يصلنا الجواب،
	 * وليست لنا إذا كان للتاجر موقع آخر يبدأ عده من الرقم نفسه.
	 *
	 * @param array<string, mixed> $answer الشحنة التي عادت.
	 * @param array<string, mixed> $sent   ما أرسلناه.
	 * @throws ApiError إذا كانت لطلب آخر.
	 */
	private static function assert_ours( array $answer, array $sent ): void {
		$tail = static fn( string $phone ): string => substr( (string) preg_replace( '/\D/', '', $phone ), -9 );
		if ( $answer['cod_amount'] !== $sent['cod_amount'] || $tail( $answer['phone'] ) !== $tail( $sent['phone'] ) ) {
			throw new ApiError(
				'reference_used',
				/* translators: %s: order number */
				sprintf( __( 'Order number %s already belongs to another shipment in your account. Set an order number prefix for this shop in the settings.', 'dahab-express' ), $sent['reference'] ),
				409
			);
		}
	}

	/** @param array<string, mixed> $answer الشحنة التي أُنشئت. */
	private static function sent_note( array $answer ): string {
		$is_arabic = str_starts_with( determine_locale(), 'ar' );
		$note      = sprintf(
			/* translators: 1: shipment number, 2: amount */
			__( 'Shipment %1$s was created. The courier will collect %2$s.', 'dahab-express' ),
			$answer['number'],
			Money::text( $answer['cod_amount'] )
		);
		foreach ( $answer['warnings'] as $warning ) {
			$note .= ' ' . $warning[ $is_arabic ? 'message' : 'message_en' ] . '.';
		}
		return $note;
	}

	/** @throws ApiError إذا استلمناها قبل التعديل، أو رُفض ما تغيّر. */
	public static function update( \WC_Order $order ): void {
		$shipment = new Shipment( $order );
		$shipment->save( Api::saved()->call( 'PATCH', 'shipments/' . $shipment->number(), OrderData::changeable( $order ) ) );
		$order->add_order_note( self::said( __( 'The shipment now matches the order.', 'dahab-express' ) ) );
	}

	/** @throws ApiError إذا استلمناها قبل الإلغاء. */
	public static function cancel( \WC_Order $order ): void {
		$shipment = self::find_lost( $order );
		if ( ! $shipment->is_open() ) {
			return;
		}
		$shipment->save( Api::saved()->call( 'POST', 'shipments/' . $shipment->number() . '/cancel' ) );
		$order->add_order_note( self::said( __( 'The shipment was cancelled.', 'dahab-express' ) ) );
	}

	/** يعرف قارئ الملاحظات من كتبها. */
	public static function said( string $text ): string {
		return __( 'Dahab Express', 'dahab-express' ) . ': ' . $text;
	}
}
