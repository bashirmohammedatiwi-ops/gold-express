<?php
/**
 * ما يصل إلينا من الطلب، وأهمه المبلغ الذي يقبضه المندوب.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

use DahabExpress\OrderData;
use PHPUnit\Framework\Attributes\DataProvider;

final class OrderDataTest extends ShopTestCase {
	public function test_everything_we_need_comes_from_the_order(): void {
		$order = $this->order();
		$this->assertSame(
			array(
				'name'           => 'مريم حسن',
				'area'           => 'العشار',
				'address'        => 'قرب جامع الرشيد',
				'description'    => '1 × قميص',
				'notes'          => null,
				'phone'          => '07701234567',
				'province'       => 'basra',
				'cod_amount'     => 45000,
				'declared_value' => 45000,
			),
			OrderData::changeable( $order )
		);
		$this->assertSame( (string) $order->get_id(), OrderData::reference( $order, 0 ) );
		$this->assertSame( $order->get_id() . '-2', OrderData::reference( $order, 1 ) );
	}

	public function test_another_receiver_gets_it_at_their_address(): void {
		$sent = OrderData::changeable(
			$this->order(
				array(
					'shipping_first_name' => 'علي',
					'shipping_country'    => 'IQ',
					'shipping_state'      => 'NAJAF',
					'shipping_city'       => 'الكوفة',
					'shipping_address_1'  => 'شارع السكة',
					'shipping_phone'      => '07809998877',
				)
			)
		);
		$this->assertSame( array( 'علي', 'najaf', '07809998877' ), array( $sent['name'], $sent['province'], $sent['phone'] ) );
	}

	/** @return array<string, array{array<string, mixed>, int}> */
	public static function amounts(): array {
		$paid = array( 'date_paid' => time() );
		return array(
			'نقداً عند التسليم'                        => array( array(), 45000 ),
			'دُفع بالبطاقة'                            => array(
				array(
					'payment_method' => 'stripe',
					...$paid,
				),
				0,
			),
			'اختار البطاقة ولم يدفع بعد'               => array( array( 'payment_method' => 'stripe' ), 45000 ),
			// ووكومرس يعدّ الطلب مدفوعاً لحظة صار «قيد التنفيذ»، والزبون لم يدفع شيئاً.
			'كتبه التاجر بيده بلا طريقة دفع'           => array(
				array(
					'payment_method' => '',
					...$paid,
				),
				45000,
			),
			'نقداً، وعدّه ووكومرس مدفوعاً'             => array( $paid, 45000 ),
			'كسر الدينار يُترك، فلا يدفع أكثر مما رأى' => array( array( 'price' => 40199.0 ), 45000 ),
		);
	}

	/** @param array<string, mixed> $over */
	#[DataProvider( 'amounts' )]
	public function test_what_the_courier_collects( array $over, int $amount ): void {
		$price = $over['price'] ?? 40000;
		unset( $over['price'] );
		$sent = OrderData::changeable( $this->order( $over, $price ) );
		$this->assertSame( $amount, $sent['cod_amount'] );
		$this->assertGreaterThanOrEqual( max( 1, $amount ), $sent['declared_value'] );
		$this->assertSame( 0, $sent['declared_value'] % 250 );
	}

	public function test_a_shop_can_add_its_own_cash_gateway(): void {
		$order = $this->order(
			array(
				'payment_method' => 'cash_card',
				'date_paid'      => time(),
			)
		);
		$this->assertSame( 0, OrderData::cod_amount( $order ) );
		$this->choose( array( 'cash_methods' => array( 'cod', 'cash_card' ) ) );
		$this->assertSame( 45000, OrderData::cod_amount( $order ) );
	}

	public function test_a_refunded_part_is_not_collected(): void {
		$order = $this->order();
		wc_create_refund(
			array(
				'order_id' => $order->get_id(),
				'amount'   => 10000,
			)
		);
		$this->assertSame( 35000, OrderData::cod_amount( wc_get_order( $order->get_id() ) ) );
	}

	public function test_an_old_shop_wrote_the_province_as_the_city(): void {
		$order = $this->order(
			array(
				'billing_state' => '',
				'billing_city'  => 'بغداد',
			)
		);
		$this->assertSame( 'بغداد', OrderData::changeable( $order )['province'] );
	}

	public function test_only_orders_that_need_a_courier(): void {
		$this->assertTrue( OrderData::needs_delivery( $this->order() ) );
		$this->assertTrue( OrderData::needs_delivery( $this->order( array( 'billing_country' => '' ) ) ) );
		$this->assertFalse( OrderData::needs_delivery( $this->order( array( 'billing_country' => 'JO' ) ) ) );

		$pickup = $this->order();
		foreach ( $pickup->get_shipping_methods() as $method ) {
			$method->set_method_id( 'pickup_location' );
		}
		$this->assertFalse( OrderData::needs_delivery( $pickup ) );

		$digital = $this->order();
		foreach ( $digital->get_items() as $item ) {
			$product = $item->get_product();
			$product->set_virtual( true );
			$product->save();
		}
		$this->assertFalse( OrderData::needs_delivery( $digital ) );
	}
}
