<?php
/**
 * الربط بلصق مفتاح واحد: نعرف حسابه، ونسجل أين تصلنا الإشعارات، ونحفظ أجوره.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Connection {
	private const OPTION       = 'dahab_express_connection';
	private const REFRESH_FEES = 'dahab_express_refresh_fees';
	private const FEES_EVERY   = 6 * HOUR_IN_SECONDS;

	public static function register(): void {
		add_action( 'action_scheduler_init', array( self::class, 'schedule' ) );
		add_action( self::REFRESH_FEES, array( self::class, 'refresh_fees' ) );
	}

	/** يُعاد مع كل طلب، فتعود المواعيد وحدها إذا حُذفت أو أُوقفت الإضافة ثم أُعيدت. */
	public static function schedule(): void {
		if ( ! self::exists() || ! is_admin() ) {
			return;
		}
		as_schedule_recurring_action( time() + self::FEES_EVERY, self::FEES_EVERY, self::REFRESH_FEES, array(), Plugin::GROUP, true );
		Events::schedule( self::secret() !== '' );
		if ( self::saved()['paused'] ?? false ) {
			self::listen( Api::saved() );
		}
	}

	/** @return array<string, mixed> */
	private static function saved(): array {
		return (array) get_option( self::OPTION, array() );
	}

	/** @param array<string, mixed> $changes ما تغيّر وحده. */
	private static function save( array $changes ): void {
		update_option( self::OPTION, array( ...self::saved(), ...$changes ), false );
	}

	public static function exists(): bool {
		return '' !== Settings::key() && array() !== self::saved();
	}

	public static function account_name(): string {
		return (string) ( self::saved()['name'] ?? '' );
	}

	public static function is_test(): bool {
		return 'test' === ( self::saved()['mode'] ?? '' );
	}

	/** @return array<int, string> أسماء متاجر الحساب بأرقامها. */
	public static function stores(): array {
		return array_column( self::saved()['stores'] ?? array(), 'name', 'id' );
	}

	/** فارغ إذا لا تصلنا الإشعارات، فنسأل نحن. */
	public static function secret(): string {
		return (string) ( self::saved()['secret'] ?? '' );
	}

	/**
	 * مفتاح جديد. لا يُحفظ شيء إذا لم يقبله السيرفر.
	 *
	 * @throws ApiError إذا رُفض المفتاح أو لم يصل.
	 */
	public static function open( string $key ): void {
		$api     = new Api( $key );
		$account = $api->get( 'account' );
		if ( ! $account['can']['create_shipments'] ) {
			throw new ApiError( 'key_not_allowed', __( 'This key cannot create shipments. Create one for a store in the merchant app.', 'dahab-express' ) );
		}
		$is_same = Settings::key() === $key;
		if ( ! $is_same ) {
			self::close();
		}
		self::save( array_intersect_key( $account, array_flip( array( 'name', 'mode', 'stores' ) ) ) );
		self::listen( $api );
	}

	/** متجر على جهاز صاحبه، أو بلا https، لا تصله الإشعارات: نسأل عنها كل خمس دقائق. */
	private static function listen( Api $api ): void {
		$secret = '';
		$url    = Events::url();
		if ( 'https' === wp_parse_url( $url, PHP_URL_SCHEME ) ) {
			try {
				$secret = $api->call( 'PUT', 'webhook', array( 'url' => $url ) )['secret'];
			} catch ( ApiError ) {
				$secret = '';
			}
		}
		self::save(
			array(
				'secret' => $secret,
				'paused' => false,
			)
		);
	}

	private static function stop_listening(): void {
		if ( '' === self::secret() ) {
			return;
		}
		try {
			Api::saved()->call( 'DELETE', 'webhook' );
		} catch ( ApiError ) {
			// مفتاح أُوقف توقفت إشعاراته معه.
			return;
		}
	}

	/** أُوقفت الإضافة. المفتاح يبقى، فتعود كما كانت إذا أُعيدت. */
	public static function pause(): void {
		if ( ! self::exists() ) {
			return;
		}
		self::stop_listening();
		self::save(
			array(
				'secret' => '',
				'paused' => true,
			)
		);
	}

	public static function close(): void {
		self::stop_listening();
		delete_option( self::OPTION );
		Fees::forget();
		Events::forget();
	}

	/** يعمل في الخلفية. إذا لم ينجح يبقى آخر جدول وصلنا. */
	public static function refresh_fees(): void {
		try {
			if ( self::exists() ) {
				Fees::fetch();
			}
		} catch ( ApiError ) {
			return;
		}
	}
}
