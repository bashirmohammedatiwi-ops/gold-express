<?php
/**
 * ما اختاره صاحب المتجر.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Settings {
	/** يشتق منه ووكومرس اسم الخيار المحفوظ ورابط الصفحة. */
	public const ID     = 'dahab_express';
	public const OPTION = 'woocommerce_' . self::ID . '_settings';

	private const DEFAULTS = array(
		'key'                => '',
		'store_id'           => '',
		'send_when'          => 'processing',
		'cash_methods'       => array( 'cod' ),
		'reference_prefix'   => '',
		'complete_delivered' => 'yes',
		'returned_status'    => '',
	);

	private static function get( string $name ): mixed {
		$saved = get_option( self::OPTION );
		$value = is_array( $saved ) ? ( $saved[ $name ] ?? null ) : null;
		return $value ?? self::DEFAULTS[ $name ];
	}

	public static function default_of( string $name ): mixed {
		return self::DEFAULTS[ $name ];
	}

	public static function key(): string {
		return (string) self::get( 'key' );
	}

	public static function store_id(): ?int {
		return absint( self::get( 'store_id' ) ) ?: null;
	}

	public static function sends_alone(): bool {
		return 'processing' === self::get( 'send_when' );
	}

	/**
	 * طرق الدفع التي يقبض مبلغها مندوبنا.
	 *
	 * @return string[]
	 */
	public static function cash_methods(): array {
		return (array) self::get( 'cash_methods' );
	}

	public static function reference_prefix(): string {
		return (string) self::get( 'reference_prefix' );
	}

	public static function completes_delivered(): bool {
		return 'yes' === self::get( 'complete_delivered' );
	}

	/** فارغة: لا يتغير الطلب إذا رجعت شحنته. */
	public static function returned_status(): string {
		return (string) self::get( 'returned_status' );
	}

	public static function page_url(): string {
		return admin_url( 'admin.php?page=wc-settings&tab=integration&section=' . self::ID );
	}
}
