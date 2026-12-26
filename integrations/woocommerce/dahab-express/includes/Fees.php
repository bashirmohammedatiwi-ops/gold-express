<?php
/**
 * أجرة كل منطقة، محفوظة في المتجر: صفحة الدفع لا تنتظرنا، وتعمل لو انقطع الاتصال بيننا.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Fees {
	private const OPTION = 'dahab_express_fees';

	/** @throws ApiError إذا لم يصل الجدول. والمحفوظ يبقى كما هو. */
	public static function fetch(): void {
		$store = Settings::store_id();
		$items = Api::saved()->get( 'fees', null === $store ? array() : array( 'store_id' => $store ) )['items'];
		$table = array();
		foreach ( $items as $area ) {
			$table[ $area['province_code'] ][ $area['name'] ] = $area['fee'];
		}
		update_option( self::OPTION, $table, false );
		// ووكومرس يحفظ أجرة السلة مع عنوانها، ولا يعرف أن الأسعار تغيرت.
		\WC_Cache_Helper::get_transient_version( 'shipping', true );
	}

	public static function forget(): void {
		delete_option( self::OPTION );
	}

	/** @return array<string, ?int> أجرة كل منطقة باسمها. null لما لا نصله. */
	private static function in( string $province ): array {
		return ( (array) get_option( self::OPTION, array() ) )[ $province ] ?? array();
	}

	/** @return string[] ما نوصل إليه منها. */
	public static function areas( string $province ): array {
		return array_keys( array_filter( self::in( $province ), 'is_int' ) );
	}

	/**
	 * المنطقة إذا بدأ بها جزء مما كتبه: «حي السعد، قرب المدرسة». أما «قرب حي السعد» فقد تكون التي بجانبها.
	 * القاعدة نفسها في السيرفر، فلا يرى الزبون أجرة ويُحاسب التاجر بأخرى.
	 */
	public static function area_named( string $province, string $written ): ?string {
		$parts = array_map( array( Names::class, 'simple' ), (array) preg_split( '/[\n،,|\/-]/u', $written ) );
		$found = array();
		foreach ( array_keys( self::in( $province ) ) as $name ) {
			$simple = Names::simple( (string) $name );
			foreach ( $parts as $part ) {
				if ( $part === $simple || str_starts_with( $part, $simple . ' ' ) ) {
					$found[ $name ] = $simple;
				}
			}
		}
		// «حي الحسين الجديد» يغلب «حي الحسين».
		$exact = array_filter(
			$found,
			static fn( string $one ): bool => ! array_filter(
				$found,
				static fn( string $other ): bool => $other !== $one && str_starts_with( $other, $one )
			)
		);
		return 1 === count( $exact ) ? (string) array_key_first( $exact ) : null;
	}

	/**
	 * أجرة العنوان. منطقة لم نعرفها أجرتها الأكثر في محافظتها، حتى يحددها موظفنا.
	 *
	 * @return int|null null إذا لا نوصل إليه.
	 */
	public static function fee( string $province, string $written ): ?int {
		$table = self::in( $province );
		$area  = self::area_named( $province, $written );
		if ( null !== $area ) {
			return $table[ $area ];
		}
		$counts = array_count_values( array_filter( $table, 'is_int' ) );
		if ( ! $counts ) {
			return null;
		}
		arsort( $counts );
		return (int) array_key_first( $counts );
	}
}
