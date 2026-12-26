<?php
/**
 * شحنة الطلب كما حفظناها معه.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Shipment {
	/** وحده ليُبحث به عن الطلب عندما يصل خبر عن شحنته. */
	public const NUMBER = '_dahab_express_number';
	/** بداية رقم كل شحنة أنشأها مفتاح تجريبي. */
	public const TEST  = 'TEST-';
	private const DATA = '_dahab_express_shipment';
	/** سبب عدم الإرسال، حتى يُرسل. */
	public const PROBLEM = '_dahab_express_problem';

	private const FINISHED = array( 'delivered', 'partially_delivered', 'returned', 'lost', 'cancelled' );

	/** @var array<string, mixed> */
	private array $data;

	public function __construct( private readonly \WC_Order $order ) {
		$this->data = (array) ( $order->get_meta( self::DATA ) ?: array() );
	}

	public static function order_of( string $number ): ?\WC_Order {
		$found = wc_get_orders(
			array(
				'limit'      => 1,
				'type'       => 'shop_order',
				// phpcs:ignore WordPress.DB.SlowDBQuery -- رقم واحد، وحقله مفهرس.
				'meta_key'   => self::NUMBER,
				// phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value' => $number,
			)
		);
		return $found[0] ?? null;
	}

	/** طلب أُلغيت شحنته يستطيع أن يُرسل من جديد، وكذلك ما أُرسل للتجربة بعد وضع المفتاح الحقيقي. */
	public function exists(): bool {
		return '' !== $this->number() && 'cancelled' !== $this->status() && ! $this->is_left_from_test();
	}

	/** أُرسل بمفتاح تجريبي ثم وُضع الحقيقي: لا شحنة له في الحقيقة. */
	public function is_left_from_test(): bool {
		return $this->is_test() && ! Connection::is_test();
	}

	public function number(): string {
		return (string) $this->order->get_meta( self::NUMBER );
	}

	public function status(): string {
		return (string) ( $this->data['status'] ?? '' );
	}

	public function is_new(): bool {
		return 'new' === $this->status();
	}

	/** لم تنته بعد: لها ملصق، وقد تُلغى. */
	public function is_open(): bool {
		return $this->exists() && ! in_array( $this->status(), self::FINISHED, true );
	}

	public function is_test(): bool {
		return str_starts_with( $this->number(), self::TEST );
	}

	public function tracking_url(): string {
		return (string) ( $this->data['tracking_url'] ?? '' );
	}

	public function cod_amount(): int {
		return (int) ( $this->data['cod_amount'] ?? 0 );
	}

	/** null إذا لم تُعرف منطقتها بعد. */
	public function fee(): ?int {
		return $this->data['fee'] ?? null;
	}

	/** نص السيرفر أدق، وهو بالعربية وحدها. */
	public function status_text(): string {
		if ( str_starts_with( determine_locale(), 'ar' ) ) {
			return (string) ( $this->data['status_text'] ?? '' );
		}
		return self::english( $this->status(), (bool) ( $this->data['is_returning'] ?? false ) );
	}

	private static function english( string $status, bool $is_returning ): string {
		if ( $is_returning && 'returned' !== $status ) {
			return 'Coming back to you';
		}
		return match ( $status ) {
			'new' => 'Ready for pickup',
			'picked_up' => 'Picked up',
			'at_warehouse' => 'In our branch',
			'in_transit' => 'Between branches',
			'out_for_delivery' => 'Out for delivery',
			'delivered' => 'Delivered',
			'partially_delivered' => 'Partly delivered',
			'returned' => 'Back with you',
			'lost' => 'Lost or damaged',
			'cancelled' => 'Cancelled',
			default => $status,
		};
	}

	/** كم شحنة سبقت لهذا الطلب وأُلغيت. */
	public function sent_before(): int {
		return $this->is_left_from_test() ? 0 : (int) ( $this->data['times'] ?? 0 );
	}

	/**
	 * يُكتب قبل الإرسال، ويُمحى عندما يصل الجواب. ما بقي منه شحنة ربما أُنشئت ولم نعرف بها.
	 *
	 * @param array<string, mixed> $sent ما نرسله الآن.
	 */
	public function ask( array $sent ): void {
		$this->write(
			array(
				'asked' => array(
					'sent'  => $sent,
					'print' => self::print_of( $this->order ),
				),
			)
		);
		$this->order->save();
	}

	/** @return array{sent: array<string, mixed>, print: string}|null */
	public function unanswered(): ?array {
		return $this->data['asked'] ?? null;
	}

	/** رُفضت، فلا شحنة نبحث عنها. */
	public function forget_ask(): void {
		$this->write( array( 'asked' => null ) );
		$this->order->save();
	}

	/** آخر حدث عرفناه. حدث أقدم منه وصل متأخراً، فلا يرجع بالحالة إلى الوراء. */
	public function last_event(): int {
		return (int) ( $this->data['event'] ?? 0 );
	}

	/** تغيّر الطلب بعد إرساله، والشحنة ما زالت على الأول. */
	public function is_behind(): bool {
		return $this->is_new() && self::print_of( $this->order ) !== ( $this->data['print'] ?? '' );
	}

	private static function print_of( \WC_Order $order ): string {
		return md5( (string) wp_json_encode( OrderData::changeable( $order ) ) );
	}

	/**
	 * شحنة عادت من السيرفر بعد إنشائها أو تعديلها أو إلغائها.
	 *
	 * @param array<string, mixed> $answer كما وصلت.
	 * @param ?string              $sent_as  الطلب كما كان عند إرسالها، إذا تغيّر بعده.
	 */
	public function save( array $answer, ?string $sent_as = null ): void {
		$is_another = $answer['number'] !== $this->number();
		$kept       = array( 'status', 'status_text', 'is_returning', 'tracking_url', 'cod_amount', 'fee' );
		$this->write(
			array(
				...array_intersect_key( $answer, array_flip( $kept ) ),
				'print' => $sent_as ?? self::print_of( $this->order ),
				'asked' => null,
				'times' => $this->sent_before() + ( $is_another ? 1 : 0 ),
			)
		);
		$this->order->update_meta_data( self::NUMBER, $answer['number'] );
		$this->order->delete_meta_data( self::PROBLEM );
		$this->order->save();
	}

	/** @param array<string, mixed> $news ما يحمله الحدث عنها. */
	public function follow( int $event, array $news ): void {
		$told = array_flip( array( 'status', 'status_text', 'is_returning', 'cod_amount' ) );
		$this->write(
			array(
				...array_intersect_key( $news, $told ),
				'event' => $event,
			)
		);
		$this->order->save();
	}

	public function complain( string $problem ): void {
		$this->order->update_meta_data( self::PROBLEM, $problem );
		$this->order->save();
	}

	public function problem(): string {
		return (string) $this->order->get_meta( self::PROBLEM );
	}

	/** @param array<string, mixed> $changes ما تغيّر وحده. */
	private function write( array $changes ): void {
		$this->data = array( ...$this->data, ...$changes );
		$this->order->update_meta_data( self::DATA, $this->data );
	}
}
