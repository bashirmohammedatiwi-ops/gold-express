<?php
/**
 * أخبار الشحنات: من سيرفرنا وحده، وبترتيبها، وتحرك الطلب كما اختار صاحبه.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

use DahabExpress\Connection;
use DahabExpress\Events;

final class EventsTest extends ShopTestCase {
	private \WC_Order $sent;

	protected function setUp(): void {
		parent::setUp();
		$this->sent = $this->confirm( $this->order() );
	}

	/**
	 * @param array<string, mixed> $over ما يختلف.
	 * @return array<string, mixed>
	 */
	private function event( int $id, string $type, array $over = array() ): array {
		$data = array(
			'number'       => 'DX-00001',
			'status'       => 'out_for_delivery',
			'status_text'  => 'خرجت للتوصيل',
			'is_returning' => false,
			'cod_amount'   => 45000,
			'part_of'      => null,
			...$over,
		);
		return array(
			'id'   => $id,
			'type' => $type,
			'data' => $data,
		);
	}

	/** @param array<string, mixed> $event */
	private function tell( array $event, string $secret = self::SECRET, int $late = 0 ): int {
		$body    = (string) wp_json_encode( $event );
		$time    = (string) ( time() - $late );
		$key     = (string) base64_decode( substr( $secret, 6 ), true );
		$request = new \WP_REST_Request( 'POST', '/dahab-express/v1/events' );
		$request->set_header( 'content-type', 'application/json' );
		$request->set_header( 'webhook-id', (string) $event['id'] );
		$request->set_header( 'webhook-timestamp', $time );
		$request->set_header( 'webhook-signature', 'v1,bm90LW91cnM= v1,' . base64_encode( hash_hmac( 'sha256', "{$event['id']}.{$time}.{$body}", $key, true ) ) );
		$request->set_body( $body );
		return rest_do_request( $request )->get_status();
	}

	private function order_status(): string {
		return wc_get_order( $this->sent->get_id() )->get_status();
	}

	public function test_a_delivered_shipment_completes_its_order(): void {
		$this->assertSame( 204, $this->tell( $this->event( 10, 'shipment.out_for_delivery' ) ) );
		$this->assertSame( array( 'processing', 'out_for_delivery' ), array( $this->order_status(), $this->shipment( $this->sent )->status() ) );
		$this->tell( $this->event( 11, 'shipment.delivered', array( 'status' => 'delivered' ) ) );
		$this->assertSame( 'completed', $this->order_status() );
		// سُجّل خطأً، فيعود مفتوحاً.
		$this->tell( $this->event( 12, 'shipment.delivery_cancelled' ) );
		$this->assertSame( 'processing', $this->order_status() );
	}

	public function test_only_our_signature_opens_the_door(): void {
		$event = $this->event( 10, 'shipment.delivered', array( 'status' => 'delivered' ) );
		$this->assertSame( 401, $this->tell( $event, 'whsec_' . base64_encode( 'someone else' ) ) );
		$this->assertSame( 401, $this->tell( $event, self::SECRET, 600 ) );
		$this->assertSame( 'processing', $this->order_status() );
	}

	public function test_old_news_never_goes_back(): void {
		$this->tell( $this->event( 11, 'shipment.delivered', array( 'status' => 'delivered' ) ) );
		$this->tell( $this->event( 10, 'shipment.out_for_delivery' ) );
		$this->tell( $this->event( 11, 'shipment.delivered', array( 'status' => 'delivered' ) ) );
		$this->assertSame( 'delivered', $this->shipment( $this->sent )->status() );
		$about = array_filter( $this->notes( $this->sent ), static fn( string $note ): bool => str_contains( $note, 'Out for delivery' ) );
		$this->assertSame( array(), $about );
	}

	public function test_a_returned_shipment_follows_the_owners_choice(): void {
		$back = array( 'status' => 'returned' );
		$this->tell( $this->event( 10, 'shipment.returned', $back ) );
		$this->assertSame( 'processing', $this->order_status() );
		$this->choose( array( 'returned_status' => 'cancelled' ) );
		$this->tell( $this->event( 11, 'shipment.returned', $back ) );
		$this->assertSame( 'cancelled', $this->order_status() );
		// الطلب أُلغي لأنها رجعت، فلا يُطلب إلغاؤها منا.
		$this->in_background( $this->sent );
		$this->assertSame( array(), $this->server->sent( 'POST', 'shipments/DX-00001/cancel' ) );
	}

	public function test_a_partly_kept_order_is_left_to_the_owner(): void {
		$kept = array(
			'status'     => 'partially_delivered',
			'cod_amount' => 20000,
		);
		$this->tell( $this->event( 10, 'shipment.partially_delivered', $kept ) );
		$rest = array(
			'number'      => 'DX-00002',
			'part_of'     => 'DX-00001',
			'status_text' => 'راجعة إليك',
		);
		$this->tell( $this->event( 11, 'shipment.returning', $rest ) );
		$this->tell( $this->event( 11, 'shipment.returning', $rest ) );
		$this->assertSame( 'processing', $this->order_status() );
		$notes = $this->notes( $this->sent );
		$this->assertCount( 1, preg_grep( '/DX-00002/', $notes ) );
		$this->assertCount( 1, preg_grep( '/20,000/', $notes ) );
		$this->assertSame( 'DX-00001', $this->shipment( $this->sent )->number() );
	}

	public function test_what_was_missed_is_read_later(): void {
		$items = array( $this->event( 10, 'shipment.delivered', array( 'status' => 'delivered' ) ), $this->event( 11, 'case.updated' ) );
		$this->server->answer(
			'GET events',
			200,
			array(
				'items'    => $items,
				'next'     => '55.11',
				'has_more' => false,
			)
		);
		Events::read();
		$this->assertSame( 'completed', $this->order_status() );
		$this->assertSame( '55.11', get_option( 'dahab_express_cursor' ) );

		$this->server->answer( 'GET events', 0, null );
		Events::read();
		$this->assertSame( '55.11', get_option( 'dahab_express_cursor' ) );
	}

	public function test_a_shop_without_https_asks_by_itself(): void {
		$this->assertSame( self::SECRET, Connection::secret() );
		update_option( 'home', 'http://localhost:8090' );
		$this->server->calls = array();
		Connection::open( self::KEY );
		$this->assertSame( '', Connection::secret() );
		$this->assertSame( array(), $this->server->sent( 'PUT', 'webhook' ) );
		$this->assertSame( 401, $this->tell( $this->event( 10, 'shipment.delivered' ), 'whsec_' ) );
	}
}
