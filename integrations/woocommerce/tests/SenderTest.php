<?php
/**
 * من الطلب إلى الشحنة: مرة واحدة، ولا يضيع طلب إذا انقطع الاتصال.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

use DahabExpress\ApiError;
use DahabExpress\OrdersList;
use DahabExpress\Sender;
use DahabExpress\Shipment;

final class SenderTest extends ShopTestCase {
	/** @return array{int, array<int, mixed>}|null متى تُعاد المحاولة، وبماذا. */
	private function next_try(): ?array {
		$waiting = as_get_scheduled_actions(
			array(
				'hook'   => 'dahab_express_send',
				'status' => \ActionScheduler_Store::STATUS_PENDING,
			)
		);
		$one     = reset( $waiting );
		return $one ? array( (int) round( ( $one->get_schedule()->get_date()->getTimestamp() - time() ) / 60 ), $one->get_args() ) : null;
	}

	public function test_a_confirmed_order_becomes_one_shipment(): void {
		$order = $this->order();
		// لا ينتظرنا الزبون: لا اتصال قبل أن تعمل الخلفية.
		$order->update_status( 'processing' );
		$this->assertSame( array(), $this->server->calls );
		$order = $this->in_background( $order );

		$this->assertCount( 1, $this->server->sent( 'POST', 'shipments' ) );
		$this->assertSame( 'Bearer ' . self::KEY, $this->server->calls[0]['key'] );
		$this->assertSame( 'DX-00001', $this->shipment( $order )->number() );
		$this->assertStringContainsString( 'DX-00001', $this->notes( $order )[0] );

		$order->update_status( 'on-hold' );
		$this->confirm( $order );
		$this->assertCount( 1, $this->server->sent( 'POST', 'shipments' ) );
	}

	public function test_nothing_is_sent_when_the_owner_sends_by_hand(): void {
		$this->choose( array( 'send_when' => 'by_hand' ) );
		$order = $this->confirm( $this->order() );
		$this->assertSame( array(), $this->server->calls );
		Sender::send( $order );
		$this->assertTrue( $this->shipment( $order )->exists() );
	}

	public function test_an_order_waits_until_we_are_back(): void {
		$this->server->answer( 'POST shipments', 0, null );
		$order = $this->confirm( $this->order() );
		$this->assertSame( array( 1, array( $order->get_id(), 1 ) ), $this->next_try() );
		$this->assertSame( '', $this->shipment( $order )->problem() );

		$this->server->answer( 'POST shipments', 503, 'Bad gateway' );
		Sender::send_waiting( $order->get_id(), 6 );
		$this->assertNotSame( '', $this->shipment( $order )->problem() );
		$this->assertContains( $order->get_id(), array_map( static fn( \WC_Order $one ): int => $one->get_id(), OrdersList::unsent() ) );
	}

	public function test_a_refused_order_says_why_and_is_not_repeated(): void {
		$this->server->refuse( 'POST shipments', 422, 'invalid_phone' );
		$order = $this->confirm( $this->order() );
		$this->assertNull( $this->next_try() );
		$this->assertSame( 'Refused: invalid_phone', $this->shipment( $order )->problem() );
		$this->assertStringContainsString( 'invalid_phone', $this->notes( $order )[0] );

		// أصلح الرقم وأرسله من جديد، فيختفي السبب.
		$this->server->answer( 'POST shipments', 201, $this->server->shipment( array(), 'DX-9' ) );
		Sender::send( wc_get_order( $order->get_id() ) );
		$this->assertSame( '', $this->shipment( $order )->problem() );
		$this->assertSame( array(), OrdersList::unsent() );
	}

	public function test_a_paused_key_is_worth_another_try(): void {
		$this->server->refuse( 'POST shipments', 403, 'key_paused' );
		$this->confirm( $this->order() );
		$this->assertSame( 1, $this->next_try()[0] );
	}

	public function test_an_order_cancelled_while_waiting_is_not_sent(): void {
		$order = $this->order();
		$order->update_status( 'processing' );
		$order->update_status( 'cancelled' );
		$this->in_background( $order );
		$this->assertSame( array(), $this->server->calls );
	}

	public function test_the_same_shipment_comes_back_after_a_lost_answer(): void {
		$order  = $this->order();
		$first  = $this->server->shipment( array( 'cod_amount' => 45000 ), 'DX-7' );
		$repeat = array(
			...$first,
			'phone'    => '07701234567',
			'warnings' => array(
				array(
					'code'       => 'already_exists',
					'message'    => 'م',
					'message_en' => 'Sent before',
				),
			),
		);
		$this->server->answer( 'POST shipments', 200, $repeat );
		Sender::send( $order );
		$this->assertSame( 'DX-7', $this->shipment( $order )->number() );
	}

	public function test_a_number_used_by_another_shop_is_never_taken_as_ours(): void {
		$order = $this->order();
		$other = $this->server->shipment(
			array(
				'cod_amount' => 45000,
				'phone'      => '07809990000',
			),
			'DX-8'
		);
		$this->server->answer(
			'POST shipments',
			200,
			array(
				...$other,
				'warnings' => array(
					array(
						'code'       => 'already_exists',
						'message'    => 'م',
						'message_en' => 'Sent before',
					),
				),
			)
		);
		try {
			Sender::send( $order );
			$this->fail( 'أُخذت شحنة غيره' );
		} catch ( ApiError $error ) {
			$this->assertSame( 'reference_used', $error->reason );
		}
		$this->assertFalse( $this->shipment( $order )->exists() );

		$this->choose( array( 'reference_prefix' => 'B-' ) );
		$this->server->answer( 'POST shipments', 201, $this->server->shipment( array() ) );
		Sender::send( $order );
		$sent = $this->server->sent( 'POST', 'shipments' );
		$this->assertSame( 'B-' . $order->get_id(), end( $sent )['reference'] );
	}

	public function test_another_currency_is_never_collected_in_dinars(): void {
		$order = $this->confirm( $this->order( array( 'currency' => 'USD' ) ) );
		$this->assertSame( array(), $this->server->calls );
		$this->assertNotSame( '', $this->shipment( $order )->problem() );
	}

	public function test_cancelling_the_order_cancels_its_shipment_and_it_can_be_sent_again(): void {
		$order = $this->confirm( $this->order() );
		$this->server->answer(
			'POST shipments/DX-00001/cancel',
			200,
			array(
				...$this->server->shipment( array(), 'DX-00001' ),
				'status' => 'cancelled',
			)
		);
		$order->update_status( 'cancelled' );
		$order = $this->in_background( $order );
		$this->assertFalse( $this->shipment( $order )->exists() );

		$this->confirm( $order );
		$sent = $this->server->sent( 'POST', 'shipments' );
		$this->assertSame( $order->get_id() . '-2', end( $sent )['reference'] );
	}

	public function test_a_shipment_we_already_hold_stays_and_the_order_says_so(): void {
		$order = $this->confirm( $this->order() );
		$this->server->refuse( 'POST shipments/DX-00001/cancel', 409, 'already_picked_up' );
		$order->update_status( 'cancelled' );
		$order = $this->in_background( $order );
		$this->assertTrue( $this->shipment( $order )->exists() );
		$this->assertStringContainsString( 'already_picked_up', $this->notes( $order )[0] );
	}

	public function test_a_changed_order_is_noticed_and_updated(): void {
		$order = $this->confirm( $this->order() );
		$this->assertFalse( $this->shipment( $order )->is_behind() );
		$order->set_billing_address_1( 'خلف مستشفى الموانئ' );
		$order->save();
		$this->assertTrue( $this->shipment( $order )->is_behind() );

		$this->server->answer( 'PATCH shipments/DX-00001', 200, $this->server->shipment( array(), 'DX-00001' ) );
		Sender::update( $order );
		$sent = $this->server->sent( 'PATCH', 'shipments/DX-00001' )[0];
		$this->assertSame( 'خلف مستشفى الموانئ', $sent['address'] );
		$this->assertArrayNotHasKey( 'reference', $sent );
		$this->assertFalse( $this->shipment( $order )->is_behind() );
	}

	public function test_the_shipment_is_found_by_its_number(): void {
		$order = $this->confirm( $this->order() );
		$this->assertSame( $order->get_id(), Shipment::order_of( 'DX-00001' )?->get_id() );
		$this->assertNull( Shipment::order_of( 'DX-404' ) );
	}

	/** شحنة وصلتنا وانقطع الاتصال قبل أن يعرف المتجر. */
	private function lose_the_answer( \WC_Order $order ): \WC_Order {
		$this->server->answer( 'POST shipments', 0, null );
		$order = $this->confirm( $order );
		$sent  = $this->server->sent( 'POST', 'shipments' )[0];
		$this->server->answer( 'GET shipments', 200, array( 'items' => array( $this->server->shipment( $sent, 'DX-7' ) ) ) );
		return $order;
	}

	public function test_cancelling_after_a_lost_answer_cancels_the_shipment_we_made(): void {
		$order     = $this->lose_the_answer( $this->order() );
		$cancelled = array(
			...$this->server->shipment( array(), 'DX-7' ),
			'status' => 'cancelled',
		);
		$this->server->answer( 'POST shipments/DX-7/cancel', 200, $cancelled );
		$order->update_status( 'cancelled' );
		$order = $this->in_background( $order );
		$this->assertCount( 1, $this->server->sent( 'POST', 'shipments/DX-7/cancel' ) );
		$this->assertSame( 'cancelled', $this->shipment( $order )->status() );
	}

	public function test_an_order_changed_after_a_lost_answer_updates_its_shipment(): void {
		$order = $this->lose_the_answer( $this->order() );
		$order->set_billing_phone( '07709998877' );
		$order->save();
		$this->server->answer( 'PATCH shipments/DX-7', 200, $this->server->shipment( array( 'phone' => '07709998877' ), 'DX-7' ) );
		Sender::send_waiting( $order->get_id(), 1 );
		$this->assertSame( '07709998877', $this->server->sent( 'PATCH', 'shipments/DX-7' )[0]['phone'] );
		$this->assertCount( 1, $this->server->sent( 'POST', 'shipments' ) );
		$this->assertSame( 'DX-7', $this->shipment( $order )->number() );
		$this->assertFalse( $this->shipment( $order )->is_behind() );
	}

	public function test_a_lost_answer_is_not_mistaken_for_another_store_of_the_account(): void {
		$this->choose( array( 'store_id' => '7' ) );
		$order = $this->lose_the_answer( $this->order() );
		$other = $this->server->shipment( array( 'cod_amount' => 99000 ), 'DX-5' );
		$ours  = $this->server->shipment( $this->server->sent( 'POST', 'shipments' )[0], 'DX-7' );
		$items = array(
			array(
				...$other,
				'store_id' => 8,
			),
			array(
				...$ours,
				'store_id' => 7,
			),
		);
		$this->server->answer( 'GET shipments', 200, array( 'items' => $items ) );
		Sender::send_waiting( $order->get_id(), 1 );
		$this->assertSame( 'DX-7', $this->shipment( $order )->number() );
	}

	public function test_an_answer_lost_before_we_made_anything_is_sent_once_more(): void {
		$order = $this->lose_the_answer( $this->order() );
		$this->server->answer( 'GET shipments', 200, array( 'items' => array() ) );
		$this->server->answer( 'POST shipments', 201, $this->server->shipment( array(), 'DX-9' ) );
		Sender::send_waiting( $order->get_id(), 1 );
		$this->assertSame( 'DX-9', $this->shipment( $order )->number() );
		$this->assertNull( $this->shipment( $order )->unanswered() );
	}

	public function test_an_order_sent_for_testing_waits_for_its_owner_after_the_live_key(): void {
		$this->server->answer( 'POST shipments', 201, $this->server->shipment( array(), 'TEST-AB12CD34' ) );
		$order = $this->confirm( $this->order() );
		$left  = static fn(): array => array_map( static fn( \WC_Order $one ): int => $one->get_id(), OrdersList::left_from_test() );
		$this->assertContains( $order->get_id(), $left() );
		$this->assertFalse( $this->shipment( $order )->exists() );
		$this->assertCount( 1, $this->server->sent( 'POST', 'shipments' ) );

		$this->server->answer( 'POST shipments', 201, $this->server->shipment( array(), 'DX-9' ) );
		Sender::send( wc_get_order( $order->get_id() ) );
		$sent = $this->server->sent( 'POST', 'shipments' );
		$this->assertSame( (string) $order->get_id(), end( $sent )['reference'] );
		$this->assertTrue( $this->shipment( $order )->exists() );
		$this->assertNotContains( $order->get_id(), $left() );
	}
}
