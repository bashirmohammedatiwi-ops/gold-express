<?php
/**
 * سيرفرنا كما تراه الإضافة. يجيب بما نطلبه منه، ويحفظ ما وصله.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

final class FakeServer {
	/** @var array<int, array{method: string, path: string, body: ?array<string, mixed>, key: string}> */
	public array $calls = array();
	/** @var array<string, array{int, mixed}> */
	private array $answers = array();
	private int $made      = 0;

	public function __construct() {
		$this->answer(
			'GET account',
			200,
			array(
				'name'      => 'متجر الواحة',
				'mode'      => 'live',
				'is_active' => true,
				'stores'    => array(
					array(
						'id'   => 7,
						'name' => 'الواحة',
					),
				),
				'can'       => array(
					'create_shipments' => true,
					'see_fees'         => true,
				),
			)
		);
		$this->answer( 'PUT webhook', 200, array( 'secret' => ShopTestCase::SECRET ) );
		$this->answer( 'DELETE webhook', 200, array( 'ok' => true ) );
		$this->answer( 'GET fees', 200, array( 'items' => self::fees() ) );
		add_filter( 'pre_http_request', array( $this, 'handle' ), 10, 3 );
	}

	/** @return array<int, array<string, mixed>> */
	private static function fees(): array {
		$rows = array(
			array( 'basra', 'العشار', 5000 ),
			array( 'basra', 'الزبير', 6000 ),
			array( 'basra', 'حي الحسين', 5000 ),
			array( 'basra', 'حي الحسين الجديد', 7000 ),
			array( 'basra', 'الفاو', null ),
			array( 'najaf', 'الكوفة', 4000 ),
		);
		return array_map(
			static fn( array $row ): array => array(
				'province_code' => $row[0],
				'name'          => $row[1],
				'fee'           => $row[2],
			),
			$rows
		);
	}

	public function answer( string $call, int $status, mixed $body ): void {
		$this->answers[ $call ] = array( $status, $body );
	}

	public function refuse( string $call, int $status, string $code ): void {
		$this->answer(
			$call,
			$status,
			array(
				'error' => array(
					'code'       => $code,
					'message'    => 'مرفوض',
					'message_en' => 'Refused: ' . $code,
					'fields'     => array(),
				),
			)
		);
	}

	/** @return array<int, array<string, mixed>> أجسام ما وصل إلى هذا المسار. */
	public function sent( string $method, string $path ): array {
		$found = array_filter( $this->calls, static fn( array $call ): bool => $call['method'] === $method && $call['path'] === $path );
		return array_column( $found, 'body' );
	}

	/**
	 * @param mixed                $answer ما أجاب به غيرنا.
	 * @param array<string, mixed> $args   الطلب.
	 */
	public function handle( mixed $answer, array $args, string $url ): mixed {
		$start = DAHAB_EXPRESS_SERVER . '/v1/';
		if ( ! str_starts_with( $url, $start ) ) {
			return new \WP_Error( 'offline', 'لا اتصال بغير سيرفرنا في الاختبار' );
		}
		$path          = explode( '?', substr( $url, strlen( $start ) ) )[0];
		$body          = null === $args['body'] ? null : json_decode( $args['body'], true );
		$this->calls[] = array(
			'method' => $args['method'],
			'path'   => $path,
			'body'   => $body,
			'key'    => $args['headers']['Authorization'] ?? '',
		);

		$known = $this->answers[ $args['method'] . ' ' . $path ] ?? null;
		if ( null !== $known && 0 === $known[0] ) {
			return new \WP_Error( 'http_request_failed', 'timed out' );
		}
		[ $status, $data ] = $known ?? array( 201, $this->shipment( (array) $body ) );
		return array(
			'headers'  => array(),
			'body'     => is_string( $data ) ? $data : wp_json_encode( $data ),
			'response' => array(
				'code'    => $status,
				'message' => '',
			),
			'cookies'  => array(),
		);
	}

	/**
	 * @param array<string, mixed> $sent ما أُرسل.
	 * @return array<string, mixed>
	 */
	public function shipment( array $sent, string $number = '' ): array {
		++$this->made;
		return array(
			'number'       => $number ?: sprintf( 'DX-%05d', $this->made ),
			'store_id'     => $sent['store_id'] ?? 7,
			'status'       => 'new',
			'status_text'  => 'جاهزة للاستلام',
			'is_returning' => false,
			'phone'        => $sent['phone'] ?? '07701234567',
			'cod_amount'   => $sent['cod_amount'] ?? 0,
			'fee'          => 5000,
			'tracking_url' => 'https://dahab.example.com/t/abc',
			'warnings'     => array(),
		);
	}

	public function stop(): void {
		remove_filter( 'pre_http_request', array( $this, 'handle' ) );
	}
}
