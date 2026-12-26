<?php
/**
 * متجر مربوط، وطلب جاهز. كل ما يكتبه الاختبار في القاعدة يُلغى بعده.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

use DahabExpress\Connection;
use DahabExpress\Fees;
use DahabExpress\Settings;
use DahabExpress\Shipment;
use PHPUnit\Framework\TestCase;

abstract class ShopTestCase extends TestCase {
	public const KEY    = 'dahab_live_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
	public const SECRET = 'whsec_c2VjcmV0LWZvci10ZXN0cy1vbmx5LTMyLWJ5dGVzISE=';

	protected FakeServer $server;

	protected function setUp(): void {
		global $wpdb;
		$wpdb->query( 'START TRANSACTION' );
		wp_cache_flush();
		update_option( 'woocommerce_currency', 'IQD' );
		update_option( 'home', 'https://shop.example.com' );
		add_filter( 'pre_wp_mail', '__return_true' );
		// ما اختاره من جرّب المتجر قبلنا، كالرحلة في المتصفح
		delete_option( Settings::OPTION );
		$this->server = new FakeServer();
		$this->connect();
	}

	protected function tearDown(): void {
		global $wpdb;
		$this->server->stop();
		$wpdb->query( 'ROLLBACK' );
		wp_cache_flush();
	}

	protected function connect(): void {
		Connection::open( self::KEY );
		$this->choose( array( 'key' => self::KEY ) );
		Fees::fetch();
		$this->server->calls = array();
	}

	/** @param array<string, mixed> $settings ما اختاره صاحب المتجر. */
	protected function choose( array $settings ): void {
		update_option( Settings::OPTION, array( ...(array) get_option( Settings::OPTION, array() ), ...$settings ) );
	}

	/** @param array<string, mixed> $over ما يختلف عن الطلب المعتاد. */
	protected function order( array $over = array(), float $price = 40000 ): \WC_Order {
		$product = new \WC_Product_Simple();
		$product->set_props(
			array(
				'name'          => 'قميص',
				'regular_price' => (string) $price,
			)
		);
		$product->save();
		$order = new \WC_Order();
		$order->add_product( $product, 1 );
		$fee = new \WC_Order_Item_Shipping();
		$fee->set_props(
			array(
				'method_id' => 'dahab_express',
				'total'     => '5000',
			)
		);
		$order->add_item( $fee );
		$order->set_props(
			array(
				'currency'           => 'IQD',
				'payment_method'     => 'cod',
				'billing_first_name' => 'مريم',
				'billing_last_name'  => 'حسن',
				'billing_phone'      => '07701234567',
				'billing_country'    => 'IQ',
				'billing_state'      => 'BASRA',
				'billing_city'       => 'العشار',
				'billing_address_1'  => 'قرب جامع الرشيد',
				...$over,
			)
		);
		$order->calculate_totals();
		$order->save();
		return $order;
	}

	/** يؤكد الطلب، وتعمل الخلفية كما تعمل في المتجر. */
	protected function confirm( \WC_Order $order ): \WC_Order {
		$order->update_status( 'processing' );
		return $this->in_background( $order );
	}

	protected function in_background( \WC_Order $order ): \WC_Order {
		\ActionScheduler_QueueRunner::instance()->run( 'اختبار' );
		return wc_get_order( $order->get_id() );
	}

	protected function shipment( \WC_Order $order ): Shipment {
		return new Shipment( wc_get_order( $order->get_id() ) );
	}

	/** @return string[] الأحدث أولاً. */
	protected function notes( \WC_Order $order ): array {
		return array_column( wc_get_order_notes( array( 'order_id' => $order->get_id() ) ), 'content' );
	}
}
