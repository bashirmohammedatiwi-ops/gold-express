<?php
/**
 * الأجرة في صفحة الدفع: من الجدول المحفوظ، وبلا اتصال.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

use DahabExpress\Fees;
use DahabExpress\Provinces;
use DahabExpress\ShippingMethod;
use PHPUnit\Framework\Attributes\DataProvider;

final class FeesTest extends ShopTestCase {
	/** @return array<string, array{string, string, ?int}> */
	public static function places(): array {
		return array(
			'المنطقة كما هي'                       => array( 'BASRA', 'الزبير', 6000 ),
			'كُتبت بشكل آخر، ومعها تفصيل'          => array( 'BASRA', 'حي الحسين، قرب المدرسة', 5000 ),
			'الاسم الأطول يغلب'                    => array( 'BASRA', 'حي الحسين الجديد', 7000 ),
			'لم نعرفها: الأجرة الأكثر في محافظتها' => array( 'BASRA', 'منطقة السوق', 5000 ),
			'منطقة لا نصلها'                       => array( 'BASRA', 'الفاو', null ),
			'محافظة لا نصلها'                      => array( 'ERBIL', 'عينكاوا', null ),
			'بلا محافظة'                           => array( '', 'العشار', null ),
			'التاء كالهاء'                         => array( 'NAJAF', 'الكوفه', 4000 ),
		);
	}

	/** @return array<string, mixed> السلة وعنوانها. */
	private static function package( string $state, string $city, float $cost = 40000, string $country = 'IQ' ): array {
		return array(
			'contents'      => array(),
			'contents_cost' => $cost,
			'destination'   => array(
				'country' => $country,
				'state'   => $state,
				'city'    => $city,
			),
		);
	}

	/**
	 * @param array<string, mixed> $package  السلة وعنوانها.
	 * @param array<string, mixed> $settings إعدادات الطريقة في منطقة الشحن.
	 */
	private function fee_at_checkout( array $package, array $settings = array() ): ?int {
		$method = new ShippingMethod( 3 );

		$method->instance_settings = array(
			'free_from' => '',
			...$settings,
		);

		$rate = current( $method->get_rates_for_package( $package ) );
		return $rate ? (int) $rate->get_cost() : null;
	}

	#[DataProvider( 'places' )]
	public function test_the_customer_sees_the_fee( string $state, string $city, ?int $fee ): void {
		$this->assertSame( $fee, $this->fee_at_checkout( self::package( $state, $city ) ) );
		$this->assertSame( array(), $this->server->calls );
	}

	public function test_no_fee_abroad_or_in_another_currency(): void {
		$this->assertNull( $this->fee_at_checkout( self::package( 'BASRA', 'العشار', 40000, 'JO' ) ) );
		update_option( 'woocommerce_currency', 'USD' );
		$this->assertNull( $this->fee_at_checkout( self::package( 'BASRA', 'العشار' ) ) );
	}

	public function test_free_delivery_from_an_amount(): void {
		$from = array( 'free_from' => '50000' );
		$this->assertSame( 0, $this->fee_at_checkout( self::package( 'BASRA', 'العشار', 50000 ), $from ) );
		$this->assertSame( 5000, $this->fee_at_checkout( self::package( 'BASRA', 'العشار', 49999 ), $from ) );
	}

	public function test_the_last_table_stays_when_we_are_down(): void {
		$this->server->answer( 'GET fees', 0, null );
		\DahabExpress\Connection::refresh_fees();
		$this->assertSame( 5000, Fees::fee( 'basra', 'العشار' ) );
	}

	public function test_only_areas_we_reach_are_suggested(): void {
		$request = new \WP_REST_Request( 'GET', '/dahab-express/v1/areas' );
		$request->set_param( 'state', 'BASRA' );
		$areas = rest_do_request( $request )->get_data();
		$this->assertContains( 'الزبير', $areas );
		$this->assertNotContains( 'الفاو', $areas );
	}

	public function test_provinces_added_by_another_plugin_are_understood(): void {
		$others         = static fn( array $all ): array => array(
			...$all,
			'IQ' => array(
				'IQ-NA' => 'النجف',
				'IQ-NI' => 'محافظة نينوى',
				'DQ'    => 'Dhi Qar',
				'X'     => 'كوكب',
			),
		);
		add_filter( 'woocommerce_states', $others, 5 );
		WC()->countries = new \WC_Countries();
		$codes          = array_map( array( Provinces::class, 'code' ), array( 'IQ-NA', 'IQ-NI', 'DQ', 'X', 'BASRA' ) );
		remove_filter( 'woocommerce_states', $others, 5 );
		WC()->countries = new \WC_Countries();
		$this->assertSame( array( 'najaf', 'nineveh', 'dhiqar', null, 'basra' ), $codes );
	}

	public function test_names_match_the_ones_our_server_knows(): void {
		$source = (string) file_get_contents( __DIR__ . '/../../../packages/shared/src/governorates.ts' );
		preg_match_all( '/^  (\w+): "([^"]+)"/m', $source, $found );
		$ours = array_combine( array_map( 'strtoupper', $found[1] ), $found[2] );
		$this->assertCount( 19, $ours );
		$this->assertSame( $ours, ( new \ReflectionClassConstant( Provinces::class, 'ARABIC' ) )->getValue() );
	}
}
