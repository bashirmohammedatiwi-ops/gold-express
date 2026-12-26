<?php
/**
 * نسخ الإضافة الجديدة من سيرفرنا، وتظهر في صفحة الإضافات كغيرها.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Updates {
	public static function register(): void {
		// ووردبريس يسأل من كُتب عنوانه في رأس الإضافة.
		add_filter( 'update_plugins_' . wp_parse_url( DAHAB_EXPRESS_SERVER, PHP_URL_HOST ), array( self::class, 'latest' ), 10, 3 );
	}

	/**
	 * @param array<string, mixed>|false $update ما عرفه غيرنا.
	 * @param array<string, string>      $data   رأس الإضافة.
	 * @param string                     $file   ملفها.
	 * @return array<string, mixed>|false
	 */
	public static function latest( $update, $data, $file ) {
		if ( plugin_basename( DAHAB_EXPRESS_FILE ) !== $file ) {
			return $update;
		}
		$answer = wp_remote_get( DAHAB_EXPRESS_SERVER . '/v1/woocommerce/latest.json' );
		$latest = is_wp_error( $answer ) ? null : json_decode( wp_remote_retrieve_body( $answer ), true );
		return is_array( $latest ) && isset( $latest['version'] ) ? $latest : $update;
	}
}
