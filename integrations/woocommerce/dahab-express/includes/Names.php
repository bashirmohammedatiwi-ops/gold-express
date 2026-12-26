<?php
/**
 * اسم المكان يكتبه الناس بأكثر من شكل. يوحّده للمقارنة، كما يفعل السيرفر.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Names {
	private const SAME = array(
		'أ' => 'ا',
		'إ' => 'ا',
		'آ' => 'ا',
		'ة' => 'ه',
		'ى' => 'ي',
	);

	public static function simple( string $name ): string {
		return trim( (string) preg_replace( '/\s+/u', ' ', strtr( $name, self::SAME ) ) );
	}

	/** «محافظة النجف» و«نجف» و«Al-Najaf» مفتاح واحد. */
	public static function key( string $name ): string {
		$key = strtolower( self::simple( $name ) );
		$key = (string) preg_replace( '/^محافظه\s+/u', '', $key );
		$key = (string) preg_replace( '/^al[\s-]/', '', $key );
		$key = (string) preg_replace( "/[\\s\\-_']/u", '', $key );
		return (string) preg_replace( '/^ال/u', '', $key );
	}
}
