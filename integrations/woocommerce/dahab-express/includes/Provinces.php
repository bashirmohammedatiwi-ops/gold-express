<?php
/**
 * محافظات العراق. ووكومرس لا يعرفها، وقد تضيفها إضافة أخرى برموزها.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Provinces {
	public const COUNTRY = 'IQ';

	/** ووكومرس يقارن رمز المحافظة بحروف كبيرة، والسيرفر بصغيرة. */
	private const ARABIC = array(
		'BAGHDAD'      => 'بغداد',
		'BASRA'        => 'البصرة',
		'NINEVEH'      => 'نينوى',
		'ERBIL'        => 'أربيل',
		'SULAYMANIYAH' => 'السليمانية',
		'DUHOK'        => 'دهوك',
		'HALABJA'      => 'حلبجة',
		'KIRKUK'       => 'كركوك',
		'NAJAF'        => 'النجف',
		'KARBALA'      => 'كربلاء',
		'BABIL'        => 'بابل',
		'ANBAR'        => 'الأنبار',
		'DIYALA'       => 'ديالى',
		'SALAHADDIN'   => 'صلاح الدين',
		'WASIT'        => 'واسط',
		'MAYSAN'       => 'ميسان',
		'DHIQAR'       => 'ذي قار',
		'MUTHANNA'     => 'المثنى',
		'QADISIYAH'    => 'القادسية',
	);
	/** ما تكتبه إضافات أخرى مكان اسم المحافظة. */
	private const OTHER_NAMES = array(
		'الموصل'       => 'NINEVEH',
		'الحلة'        => 'BABIL',
		'الديوانية'    => 'QADISIYAH',
		'الناصرية'     => 'DHIQAR',
		'العمارة'      => 'MAYSAN',
		'السماوة'      => 'MUTHANNA',
		'الكوت'        => 'WASIT',
		'Ninawa'       => 'NINEVEH',
		'Mosul'        => 'NINEVEH',
		'Basrah'       => 'BASRA',
		'Arbil'        => 'ERBIL',
		'Sulaimaniyah' => 'SULAYMANIYAH',
		'Dohuk'        => 'DUHOK',
		'Babylon'      => 'BABIL',
		'Dhi Qar'      => 'DHIQAR',
		'Thi Qar'      => 'DHIQAR',
		'Salah al-Din' => 'SALAHADDIN',
	);

	/** @return array<string, string> بلغة المتجر. */
	public static function names(): array {
		if ( str_starts_with( determine_locale(), 'ar' ) ) {
			return self::ARABIC;
		}
		return array_combine( array_keys( self::ARABIC ), array_map( 'ucfirst', array_map( 'strtolower', array_keys( self::ARABIC ) ) ) );
	}

	/** رمزها عند السيرفر، مما يحفظه ووكومرس مع العنوان. null إذا لم نعرفها. */
	public static function code( string $state ): ?string {
		$known = strtoupper( $state );
		if ( ! isset( self::ARABIC[ $known ] ) ) {
			$known = self::by_name()[ Names::key( self::written( $state ) ) ] ?? null;
		}
		return null === $known ? null : strtolower( $known );
	}

	/** الاسم كما يراه الزبون، أو ما كتبه بيده. */
	public static function written( string $state ): string {
		$names = WC()->countries->get_states( self::COUNTRY );
		return (string) ( is_array( $names ) ? ( $names[ $state ] ?? $state ) : $state );
	}

	/** @return array<string, string> رموزها بأسمائها موحدة. */
	private static function by_name(): array {
		static $known = null;
		if ( null === $known ) {
			$all   = array( ...array_flip( self::ARABIC ), ...self::OTHER_NAMES );
			$known = array_combine( array_keys( self::ARABIC ), array_keys( self::ARABIC ) );
			$known = array_combine( array_map( array( Names::class, 'key' ), array_keys( $known ) ), $known );
			foreach ( $all as $name => $code ) {
				$known[ Names::key( $name ) ] = $code;
			}
		}
		return $known;
	}
}
