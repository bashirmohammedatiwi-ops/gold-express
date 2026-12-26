<?php
/**
 * أجرة التوصيل كما اتفق عليها التاجر معنا. تُضاف إلى منطقة شحن في ووكومرس.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class ShippingMethod extends \WC_Shipping_Method {
	public const ID = 'dahab_express';

	/** @param int $instance_id رقمها في منطقة الشحن. */
	public function __construct( $instance_id = 0 ) {
		parent::__construct( $instance_id );
		$this->id                 = self::ID;
		$this->method_title       = __( 'Dahab Express', 'dahab-express' );
		$this->method_description = __( 'Your agreed delivery fee, by governorate and area.', 'dahab-express' );
		$this->supports           = array( 'shipping-zones', 'instance-settings', 'instance-settings-modal' );
		$this->tax_status         = 'none';

		$this->instance_form_fields = array(
			'title'     => array(
				'title'   => __( 'Name at checkout', 'dahab-express' ),
				'type'    => 'text',
				'default' => __( 'Home delivery', 'dahab-express' ),
			),
			'free_from' => array(
				'title'             => __( 'Free delivery from', 'dahab-express' ),
				'type'              => 'number',
				'description'       => __( 'Order amount in dinars. You pay the fee for these orders. Leave it empty to always charge it.', 'dahab-express' ),
				'default'           => '',
				'custom_attributes' => array( 'min' => '0' ),
			),
		);

		$this->title = $this->get_option( 'title' );
		add_action(
			'woocommerce_update_options_shipping_' . $this->id,
			function (): void {
				$this->process_admin_options();
			}
		);
	}

	/** متجر لا يوصل إلى العراق بعد تُضاف له المنطقة وطريقتنا. وما رتبه صاحبه بنفسه لا يُمس. */
	public static function offer(): void {
		foreach ( \WC_Shipping_Zones::get_zones() as $zone ) {
			foreach ( $zone['zone_locations'] as $known ) {
				// محافظة منه تُكتب IQ:BAGHDAD.
				if ( str_starts_with( $known->code, Provinces::COUNTRY ) ) {
					return;
				}
			}
		}
		$zone = new \WC_Shipping_Zone();
		$zone->set_zone_name( __( 'Iraq', 'dahab-express' ) );
		$zone->add_location( Provinces::COUNTRY, 'country' );
		$zone->save();
		$zone->add_shipping_method( self::ID );
	}

	/** @param array<string, mixed> $package السلة وعنوانها. */
	public function calculate_shipping( $package = array() ): void {
		$to       = $package['destination'];
		$province = Provinces::COUNTRY === $to['country'] ? Provinces::code( (string) $to['state'] ) : null;
		$fee      = null === $province || ! Money::is_dinar() ? null : Fees::fee( $province, (string) $to['city'] );
		if ( null === $fee ) {
			return;
		}
		$free_from = (float) $this->get_option( 'free_from' );
		$is_free   = $free_from > 0 && (float) $package['contents_cost'] >= $free_from;
		$this->add_rate(
			array(
				'id'      => $this->get_rate_id(),
				'label'   => $this->title,
				'cost'    => $is_free ? 0 : $fee,
				'package' => $package,
			)
		);
	}
}
