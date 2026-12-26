<?php
/**
 * الربط بلصق مفتاح، وما يحدث للمفتاح بعده.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

use DahabExpress\Connection;
use DahabExpress\Fees;
use DahabExpress\Settings;
use DahabExpress\SettingsPage;

final class ConnectionTest extends ShopTestCase {
	/** @param array<string, mixed> $posted ما كتبه صاحب المتجر في الصفحة. */
	private function save_page( array $posted ): SettingsPage {
		$page  = new SettingsPage();
		$names = array();
		foreach ( array(
			'send_when'    => 'processing',
			'cash_methods' => array( 'cod' ),
			...$posted,
		) as $name => $value ) {
			$names[ $page->get_field_key( $name ) ] = $value;
		}
		$page->set_post_data( $names );
		$page->process_admin_options();
		return $page;
	}

	private const OTHER = 'dahab_live_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

	public function test_one_pasted_key_is_enough(): void {
		Connection::close();
		$this->choose( array( 'key' => '' ) );
		$this->server->calls = array();
		$this->save_page( array( 'key' => '  ' . self::OTHER . "\n" ) );
		$this->assertSame( self::OTHER, Settings::key() );
		$this->assertSame( 'متجر الواحة', Connection::account_name() );
		$this->assertSame( self::SECRET, Connection::secret() );
		$this->assertStringStartsWith( 'https://shop.example.com/', $this->server->sent( 'PUT', 'webhook' )[0]['url'] );
		$this->assertSame( 5000, Fees::fee( 'basra', 'العشار' ) );
	}

	public function test_a_shop_without_iraq_can_deliver_there_at_once(): void {
		foreach ( \WC_Shipping_Zones::get_zones() as $zone ) {
			\WC_Shipping_Zones::delete_zone( $zone['zone_id'] );
		}
		Connection::open( self::KEY );
		Connection::open( self::KEY );
		$zones = array_values( \WC_Shipping_Zones::get_zones() );
		$this->assertCount( 1, $zones );
		$this->assertSame( array( 'dahab_express' ), array_column( $zones[0]['shipping_methods'], 'id' ) );

		// من رتب توصيله بنفسه يبقى كما رتبه.
		$zone = new \WC_Shipping_Zone( $zones[0]['zone_id'] );
		foreach ( $zone->get_shipping_methods() as $method ) {
			$zone->delete_shipping_method( $method->get_instance_id() );
		}
		$zone->clear_locations();
		$zone->add_location( 'IQ:BASRA', 'state' );
		$zone->save();
		Connection::open( self::KEY );
		$this->assertCount( 1, \WC_Shipping_Zones::get_zones() );
		$this->assertSame( array(), ( new \WC_Shipping_Zone( $zones[0]['zone_id'] ) )->get_shipping_methods() );
	}

	public function test_a_wrong_key_changes_nothing(): void {
		$this->server->refuse( 'GET account', 401, 'bad_key' );
		$page = $this->save_page( array( 'key' => self::OTHER ) );
		$this->assertSame( self::KEY, Settings::key() );
		$this->assertTrue( Connection::exists() );
		$this->assertContains( 'Refused: bad_key', $page->get_errors() );
	}

	public function test_an_empty_field_keeps_the_key_and_never_shows_it(): void {
		$page = $this->save_page( array( 'key' => '' ) );
		$this->assertSame( self::KEY, Settings::key() );
		$html = $page->generate_settings_html( array(), false );
		$this->assertStringNotContainsString( substr( self::KEY, 0, 20 ), $html );
		$this->assertStringNotContainsString( self::SECRET, $html );
		$this->assertStringContainsString( 'متجر الواحة', $html );
	}

	public function test_a_key_that_only_reads_is_refused(): void {
		$this->server->answer(
			'GET account',
			200,
			array(
				'name'   => 'س',
				'mode'   => 'live',
				'stores' => array(),
				'can'    => array( 'create_shipments' => false ),
			)
		);
		$this->assertNotEmpty( $this->save_page( array( 'key' => self::OTHER ) )->get_errors() );
		$this->assertSame( self::KEY, Settings::key() );
	}

	public function test_an_account_with_stores_asks_which_one(): void {
		$stores = array(
			array(
				'id'   => 7,
				'name' => 'الواحة',
			),
			array(
				'id'   => 8,
				'name' => 'النخيل',
			),
		);
		$this->server->answer(
			'GET account',
			200,
			array(
				'name'   => 'س',
				'mode'   => 'live',
				'stores' => $stores,
				'can'    => array( 'create_shipments' => true ),
			)
		);
		Connection::open( self::KEY );
		$this->assertSame( array( '', 7, 8 ), array_keys( ( new SettingsPage() )->get_form_fields()['store_id']['options'] ) );
		$this->save_page( array( 'store_id' => '8' ) );
		$this->assertSame( 8, Settings::store_id() );
		$this->confirm( $this->order() );
		$this->assertSame( 8, $this->server->sent( 'POST', 'shipments' )[0]['store_id'] );
	}

	public function test_disconnecting_stops_the_news_and_forgets_the_key(): void {
		$_POST['dahab_express_disconnect'] = '1';
		$this->save_page( array() );
		unset( $_POST['dahab_express_disconnect'] );
		$this->assertSame( '', Settings::key() );
		$this->assertFalse( Connection::exists() );
		$this->assertCount( 1, $this->server->sent( 'DELETE', 'webhook' ) );
		$this->assertNull( Fees::fee( 'basra', 'العشار' ) );
		$this->confirm( $this->order() );
		$this->assertSame( array(), $this->server->sent( 'POST', 'shipments' ) );
	}

	public function test_turning_the_plugin_off_and_on_brings_everything_back(): void {
		\DahabExpress\Plugin::stop();
		$this->assertSame( '', Connection::secret() );
		$this->assertCount( 1, $this->server->sent( 'DELETE', 'webhook' ) );
		Connection::schedule();
		$this->assertSame( self::SECRET, Connection::secret() );
		$this->assertTrue( as_has_scheduled_action( 'dahab_express_read_events' ) );
		$this->assertTrue( as_has_scheduled_action( 'dahab_express_refresh_fees' ) );
	}
}
