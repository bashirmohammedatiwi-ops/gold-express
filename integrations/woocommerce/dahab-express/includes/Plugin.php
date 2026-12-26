<?php
/**
 * بداية الإضافة: كل قسم يربط نفسه بووكومرس.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Plugin {
	/** كل ما نؤجله إلى الخلفية باسم مجموعة واحدة، فيوقف مرة واحدة. */
	public const GROUP = 'dahab-express';

	public static function start(): void {
		add_action( 'init', array( self::class, 'load_texts' ) );
		add_filter( 'woocommerce_integrations', static fn( array $all ): array => array( ...$all, SettingsPage::class ) );
		add_filter(
			'woocommerce_shipping_methods',
			static fn( array $all ): array => array(
				...$all,
				ShippingMethod::ID => ShippingMethod::class,
			)
		);
		Connection::register();
		Places::register();
		Sender::register();
		Events::register();
		CustomerTracking::register();
		Updates::register();
		if ( is_admin() ) {
			OrderActions::register();
			OrderPanel::register();
			OrdersList::register();
		}
	}

	public static function load_texts(): void {
		load_plugin_textdomain( 'dahab-express', false, dirname( plugin_basename( DAHAB_EXPRESS_FILE ) ) . '/languages' );
	}

	/** أُوقفت الإضافة: لا يبقى عمل مؤجل، ولا إشعارات تصل إلى عنوان لا يستقبل. */
	public static function stop(): void {
		if ( function_exists( 'as_unschedule_all_actions' ) ) {
			as_unschedule_all_actions( '', array(), self::GROUP );
		}
		Connection::pause();
	}
}
