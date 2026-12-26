<?php
/**
 * الطلب كما تفهمه واجهة الربط.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class OrderData {
	private const LONGEST = array(
		'name'        => 120,
		'area'        => 120,
		'address'     => 400,
		'description' => 400,
		'notes'       => 400,
	);
	/** يستلمه الزبون من المتجر بنفسه. */
	private const PICKED_UP_BY_CUSTOMER = array( 'local_pickup', 'pickup_location' );

	/** هل يحتاج هذا الطلب من يوصله؟ تنزيلات، أو بلد آخر، أو يأتي الزبون إليه: لا. */
	public static function needs_delivery( \WC_Order $order ): bool {
		$country = self::place( $order, 'country' );
		if ( '' !== $country && Provinces::COUNTRY !== $country ) {
			return false;
		}
		foreach ( $order->get_shipping_methods() as $method ) {
			if ( in_array( $method->get_method_id(), self::PICKED_UP_BY_CUSTOMER, true ) ) {
				return false;
			}
		}
		foreach ( $order->get_items() as $item ) {
			$product = $item instanceof \WC_Order_Item_Product ? $item->get_product() : null;
			// منتج حُذف بعد الطلب بضاعة حتى يثبت غير ذلك.
			if ( ! $product || $product->needs_shipping() ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * ما يقبضه المندوب. صفر فقط إذا دُفع الطلب بطريقة ليست نقداً: طلب كتبه التاجر بيده بلا طريقة دفع
	 * يعدّه ووكومرس مدفوعاً، ومندوبنا لا يترك مالاً بسببه.
	 */
	public static function cod_amount( \WC_Order $order ): int {
		$method     = $order->get_payment_method();
		$is_prepaid = '' !== $method && ! in_array( $method, Settings::cash_methods(), true ) && $order->get_date_paid();
		$due        = $is_prepaid ? 0.0 : (float) $order->get_total() - (float) $order->get_total_refunded();
		/**
		 * لمتجر له قاعدة أخرى، كعربون دُفع قبل التوصيل.
		 *
		 * @param int       $amount المبلغ بالدينار.
		 * @param \WC_Order $order  الطلب.
		 */
		return (int) apply_filters( 'dahab_express_cod_amount', Money::in_cash( max( 0.0, $due ) ), $order );
	}

	/** @return array<string, mixed> ما يجوز تعديله قبل أن نستلم الشحنة. */
	public static function changeable( \WC_Order $order ): array {
		$state = self::place( $order, 'state' );
		$city  = self::place( $order, 'city' );
		$goods = (float) $order->get_subtotal() - (float) $order->get_discount_total();
		$cod   = self::cod_amount( $order );
		$texts = array(
			'name'        => trim( self::place( $order, 'first_name' ) . ' ' . self::place( $order, 'last_name' ) ),
			'area'        => $city,
			'address'     => implode( '، ', array_filter( array( self::place( $order, 'address_1' ), self::place( $order, 'address_2' ) ) ) ) ?: $city,
			'description' => self::goods( $order ),
			'notes'       => $order->get_customer_note(),
		);
		foreach ( $texts as $name => $text ) {
			$texts[ $name ] = mb_substr( trim( $text ), 0, self::LONGEST[ $name ] ) ?: null;
		}
		return array(
			...$texts,
			'phone'          => $order->get_shipping_phone() ?: $order->get_billing_phone(),
			// متاجر قديمة بلا محافظات تكتبها في حقل المدينة.
			'province'       => '' === $state ? $city : ( Provinces::code( $state ) ?? Provinces::written( $state ) ),
			'cod_amount'     => $cod,
			'declared_value' => max( $cod, Money::worth( $goods ) ),
		);
	}

	/**
	 * رقم الطلب عندنا. إعادة إرساله تعيد شحنته الأولى، فشحنة جديدة بعد إلغاء تحتاج رقماً آخر.
	 *
	 * @param int $sent كم شحنة سبقت لهذا الطلب.
	 */
	public static function reference( \WC_Order $order, int $sent ): string {
		return Settings::reference_prefix() . $order->get_order_number() . ( $sent > 0 ? '-' . ( $sent + 1 ) : '' );
	}

	/** من عنوان التوصيل، أو عنوان الدفع إذا لم يُكتب غيره. */
	private static function place( \WC_Order $order, string $field ): string {
		$from = $order->has_shipping_address() ? 'shipping' : 'billing';
		return (string) $order->{"get_{$from}_{$field}"}();
	}

	private static function goods( \WC_Order $order ): string {
		$lines = array();
		foreach ( $order->get_items() as $item ) {
			$lines[] = $item->get_quantity() . ' × ' . $item->get_name();
		}
		return implode( '، ', $lines );
	}
}
