<?php
/**
 * الدينار وأصغر ورقة منه.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Money {
	private const STEP = 250;

	public static function is_dinar(): bool {
		return 'IQD' === get_woocommerce_currency();
	}

	/** ما يدفعه الزبون نقداً. لا يزيد على ما رآه عند الشراء، فالكسر يُترك. */
	public static function in_cash( float $amount ): int {
		return self::STEP * (int) floor( round( $amount, 2 ) / self::STEP );
	}

	/** قيمة البضاعة لا تقل عن حقيقتها. */
	public static function worth( float $amount ): int {
		return self::STEP * (int) ceil( round( $amount, 2 ) / self::STEP );
	}

	public static function text( int $amount ): string {
		return number_format_i18n( $amount ) . ' ' . __( 'IQD', 'dahab-express' );
	}
}
