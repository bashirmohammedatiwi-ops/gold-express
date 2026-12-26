<?php
/**
 * إعدادات الربط: مفتاح يُلصق مرة واحدة، والباقي له قيمة تصلح لأكثر المتاجر.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class SettingsPage extends \WC_Integration {
	public function __construct() {
		$this->id                 = Settings::ID;
		$this->method_title       = __( 'Dahab Express', 'dahab-express' );
		$this->method_description = __( 'Orders become shipments by themselves, and their status comes back here.', 'dahab-express' );
		add_action(
			'woocommerce_update_options_integration_' . $this->id,
			function (): void {
				$this->process_admin_options();
			}
		);
	}

	public function init_form_fields(): void {
		$this->form_fields = array(
			'key'                => array(
				'title' => __( 'Key', 'dahab-express' ),
				'type'  => 'key',
			),
			...$this->store_field(),
			'send_when'          => array(
				'title'       => __( 'Send orders', 'dahab-express' ),
				'type'        => 'select',
				'options'     => array(
					'processing' => __( 'By themselves, when the order is confirmed (Processing)', 'dahab-express' ),
					'by_hand'    => __( 'Only when I send them', 'dahab-express' ),
				),
				'description' => __( 'Orders for local pickup, digital goods and other countries are never sent.', 'dahab-express' ),
			),
			'cash_methods'       => array(
				'title'       => __( 'The courier collects for', 'dahab-express' ),
				'type'        => 'multiselect',
				'class'       => 'wc-enhanced-select',
				'options'     => $this->payment_methods(),
				'description' => __( 'Orders paid any other way are delivered without collecting money.', 'dahab-express' ),
			),
			'complete_delivered' => array(
				'title' => __( 'When it is delivered', 'dahab-express' ),
				'type'  => 'checkbox',
				'label' => __( 'Mark the order as completed', 'dahab-express' ),
			),
			'returned_status'    => array(
				'title'   => __( 'When it comes back to you', 'dahab-express' ),
				'type'    => 'select',
				'options' => array(
					''          => __( 'Leave the order as it is', 'dahab-express' ),
					'cancelled' => __( 'Cancel the order, and put its goods back in stock', 'dahab-express' ),
					'failed'    => __( 'Mark the order as failed', 'dahab-express' ),
				),
			),
			'reference_prefix'   => array(
				'title'       => __( 'Order number prefix', 'dahab-express' ),
				'type'        => 'text',
				'description' => __( 'Only if you have another shop on the same account, so their order numbers do not meet. Example: B-', 'dahab-express' ),
			),
		);
		foreach ( $this->form_fields as $name => $field ) {
			$this->form_fields[ $name ]['default'] = Settings::default_of( $name );
		}
	}

	/** @return array<string, array<string, mixed>> لمن له أكثر من متجر في حسابه. */
	private function store_field(): array {
		$stores = Connection::stores();
		if ( count( $stores ) < 2 ) {
			return array();
		}
		return array(
			'store_id' => array(
				'title'   => __( 'Which of your stores is this?', 'dahab-express' ),
				'type'    => 'select',
				'options' => array( '' => __( 'Choose', 'dahab-express' ) ) + $stores,
			),
		);
	}

	/** @return array<string, string> */
	private function payment_methods(): array {
		$gateways = WC()->payment_gateways()->payment_gateways();
		return array_map( static fn( \WC_Payment_Gateway $one ): string => $one->get_method_title() ?: $one->id, $gateways );
	}

	/**
	 * تُملأ عند العرض والحفظ وحدهما: ووكومرس ينشئ هذا الكائن في كل صفحة.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	public function get_form_fields(): array {
		$this->init_form_fields();
		return parent::get_form_fields();
	}

	/** حقل المفتاح لا يعيد عرضه: يُلصق ولا يُقرأ. */
	public function generate_key_html( string $name ): string {
		$field = $this->get_field_key( $name );
		ob_start();
		?>
		<tr valign="top">
			<th scope="row" class="titledesc"><label for="<?php echo esc_attr( $field ); ?>"><?php esc_html_e( 'Key', 'dahab-express' ); ?></label></th>
			<td class="forminp">
				<?php $this->show_state(); ?>
				<input type="password" class="input-text regular-input" autocomplete="off" dir="ltr"
					id="<?php echo esc_attr( $field ); ?>" name="<?php echo esc_attr( $field ); ?>"
					placeholder="<?php echo esc_attr( Connection::exists() ? __( 'Paste another key to replace it', 'dahab-express' ) : 'dahab_live_…' ); ?>">
				<p class="description"><?php esc_html_e( 'In the merchant app: My account, then Integration, then a new key for a store.', 'dahab-express' ); ?></p>
				<?php if ( Connection::exists() ) : ?>
					<label><input type="checkbox" name="dahab_express_disconnect" value="1"> <?php esc_html_e( 'Disconnect this shop', 'dahab-express' ); ?></label>
				<?php endif; ?>
			</td>
		</tr>
		<?php
		return (string) ob_get_clean();
	}

	private function show_state(): void {
		if ( ! Connection::exists() ) {
			return;
		}
		/* translators: %s: merchant name */
		$text  = '✓ ' . sprintf( __( 'Connected to %s.', 'dahab-express' ), Connection::account_name() );
		$text .= ' ' . ( '' === Connection::secret()
			? __( 'We check for news every five minutes.', 'dahab-express' )
			: __( 'News arrives within seconds.', 'dahab-express' ) );
		printf( '<p><strong>%s</strong></p>', esc_html( $text ) );
		if ( Connection::is_test() ) {
			printf( '<p style="color:#996800">%s</p>', esc_html__( 'This is a test key: nothing is really delivered. Paste the live key when you are ready.', 'dahab-express' ) );
		}
		if ( ! Money::is_dinar() ) {
			printf( '<p style="color:#b32d2e">%s</p>', esc_html__( 'Your shop does not sell in Iraqi dinars, so its orders cannot be sent.', 'dahab-express' ) );
		}
	}

	/**
	 * فارغ: يبقى المفتاح الأول. والجديد لا يُحفظ حتى يقبله السيرفر.
	 *
	 * @throws \Exception نصه يظهر فوق الصفحة.
	 */
	public function validate_key_field( string $name, ?string $value ): string {
		// phpcs:ignore WordPress.Security.NonceVerification -- فحصه ووكومرس قبل أن يحفظ.
		if ( isset( $_POST['dahab_express_disconnect'] ) ) {
			Connection::close();
			return '';
		}
		$key = trim( (string) $value );
		if ( '' === $key ) {
			return Settings::key();
		}
		Connection::open( $key );
		return $key;
	}

	public function process_admin_options(): bool {
		$is_saved = parent::process_admin_options();
		if ( Connection::exists() ) {
			try {
				Fees::fetch();
			} catch ( ApiError $error ) {
				$this->add_error( $error->getMessage() );
			}
		}
		foreach ( $this->get_errors() as $error ) {
			\WC_Admin_Settings::add_error( $error );
		}
		$this->init_form_fields();
		return $is_saved;
	}
}
