<?php
/**
 * رفض من السيرفر، أو سيرفر لم يجب.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class ApiError extends \Exception {
	/** يزول وحده: ضغط، أو مفتاح توقف مؤقتاً ويعيده صاحبه. */
	private const PASSING = array( 'rate_limited', 'busy', 'key_paused' );

	public function __construct(
		public readonly string $reason,
		string $message,
		private readonly int $status = 0,
	) {
		parent::__construct( $message );
	}

	/**
	 * من جواب السيرفر. نص كل حقل أوضح من النص العام.
	 *
	 * @param int   $status رقم الجواب.
	 * @param mixed $body   جسمه، وقد لا يكون منا إذا أجاب وسيط بيننا.
	 */
	public static function from_answer( int $status, mixed $body ): self {
		$error = is_array( $body ) ? ( $body['error'] ?? null ) : null;
		if ( ! is_array( $error ) || ! isset( $error['code'] ) ) {
			/* translators: %d: HTTP status */
			return new self( 'no_answer', sprintf( __( 'Dahab Express did not answer (%d).', 'dahab-express' ), $status ), $status );
		}
		$text  = str_starts_with( determine_locale(), 'ar' ) ? 'message' : 'message_en';
		$texts = array_map(
			static fn( array $field ): string => $field['field'] . ': ' . $field[ $text ],
			$error['fields'] ?? array()
		);
		return new self( (string) $error['code'], $texts ? implode( ' ', $texts ) : (string) $error[ $text ], $status );
	}

	public static function no_connection( string $why ): self {
		/* translators: %s: reason */
		return new self( 'no_connection', sprintf( __( 'Could not reach Dahab Express: %s', 'dahab-express' ), $why ) );
	}

	/** المحاولة نفسها قد تنجح بعد قليل. */
	public function may_pass(): bool {
		return 0 === $this->status || $this->status >= 500 || in_array( $this->reason, self::PASSING, true );
	}
}
