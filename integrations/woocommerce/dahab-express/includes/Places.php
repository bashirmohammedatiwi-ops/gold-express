<?php
/**
 * عنوان العراق في صفحة الدفع: محافظة ومنطقة، بلا رمز بريدي. والمناطق تُقترح والزبون يكتب.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Places {
	private const CACHED = 'public, max-age=3600';

	public static function register(): void {
		add_filter( 'woocommerce_states', array( self::class, 'add_provinces' ) );
		add_filter( 'woocommerce_get_country_locale', array( self::class, 'describe_address' ) );
		foreach ( array( 'option_', 'default_option_' ) as $moment ) {
			add_filter( $moment . 'woocommerce_checkout_phone_field', array( self::class, 'require_phone' ) );
		}
		add_action( 'rest_api_init', array( self::class, 'add_route' ) );
		add_action( 'wp_enqueue_scripts', array( self::class, 'add_script' ) );
	}

	/**
	 * @param array<string, array<string, string>> $states محافظات كل بلد.
	 * @return array<string, array<string, string>>
	 */
	public static function add_provinces( array $states ): array {
		if ( empty( $states[ Provinces::COUNTRY ] ) ) {
			$states[ Provinces::COUNTRY ] = Provinces::names();
		}
		return $states;
	}

	/**
	 * @param array<string, array<string, array<string, mixed>>> $locale حقول العنوان لكل بلد.
	 * @return array<string, array<string, array<string, mixed>>>
	 */
	public static function describe_address( array $locale ): array {
		$ours = array(
			'state'     => array(
				'label'    => __( 'Governorate', 'dahab-express' ),
				'required' => true,
				'priority' => 42,
			),
			'city'      => array(
				'label'    => __( 'Area or neighbourhood', 'dahab-express' ),
				'priority' => 44,
			),
			'address_1' => array(
				'label'       => __( 'Address and nearest landmark', 'dahab-express' ),
				'placeholder' => '',
			),
			'postcode'  => array(
				'required' => false,
				'hidden'   => true,
			),
		);

		$locale[ Provinces::COUNTRY ] = array_replace_recursive( $locale[ Provinces::COUNTRY ] ?? array(), $ours );
		return $locale;
	}

	/** ووكومرس يجعله اختيارياً في المتاجر الجديدة، والمندوب لا يصل بلا اتصال */
	public static function require_phone( mixed $rule ): mixed {
		$is_iraqi = str_starts_with( (string) get_option( 'woocommerce_default_country' ), Provinces::COUNTRY );
		return $is_iraqi ? 'required' : $rule;
	}

	public static function add_route(): void {
		register_rest_route(
			'dahab-express/v1',
			'/areas',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'args'                => array(
					'state' => array(
						'type'     => 'string',
						'required' => true,
					),
				),
				'callback'            => static function ( \WP_REST_Request $request ): \WP_REST_Response {
					$province = Provinces::code( (string) $request['state'] );
					$answer   = new \WP_REST_Response( null === $province ? array() : Fees::areas( $province ) );
					$answer->header( 'Cache-Control', self::CACHED );
					return $answer;
				},
			)
		);
	}

	public static function add_script(): void {
		if ( ! is_checkout() && ! is_cart() ) {
			return;
		}
		$file = plugin_dir_path( DAHAB_EXPRESS_FILE ) . 'assets/areas.js';
		wp_enqueue_script( 'dahab-express-areas', plugins_url( 'assets/areas.js', DAHAB_EXPRESS_FILE ), array(), (string) filemtime( $file ), array( 'in_footer' => true ) );
		wp_add_inline_script(
			'dahab-express-areas',
			'window.dahabExpressAreas = ' . wp_json_encode( rest_url( 'dahab-express/v1/areas' ) ) . ';',
			'before'
		);
	}
}
