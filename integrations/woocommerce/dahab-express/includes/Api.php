<?php
/**
 * واجهة الربط /v1. المفتاح لا يخرج من سيرفر المتجر إلا إليها.
 *
 * @package DahabExpress
 */

namespace DahabExpress;

defined( 'ABSPATH' ) || exit;

final class Api {
	private const TIMEOUT = 20;

	public function __construct( private readonly string $key ) {}

	public static function saved(): self {
		return new self( Settings::key() );
	}

	/**
	 * @param array<string, scalar> $query ما بعد علامة السؤال.
	 * @return array<string, mixed>
	 * @throws ApiError إذا رُفض أو لم يصل.
	 */
	public function get( string $path, array $query = array() ): array {
		return self::decoded( $this->send( 'GET', add_query_arg( array_map( 'rawurlencode', $query ), $path ) ) );
	}

	/**
	 * @param array<string, mixed>|null $body يُرسل JSON.
	 * @return array<string, mixed>
	 * @throws ApiError إذا رُفض أو لم يصل.
	 */
	public function call( string $method, string $path, ?array $body = null ): array {
		return self::decoded( $this->send( $method, $path, $body ) );
	}

	/**
	 * ملف كما هو.
	 *
	 * @param array<string, scalar> $query ما بعد علامة السؤال.
	 * @throws ApiError إذا رُفض أو لم يصل.
	 */
	public function file( string $path, array $query ): string {
		return $this->send( 'GET', add_query_arg( array_map( 'rawurlencode', $query ), $path ) );
	}

	/**
	 * @param array<string, mixed>|null $body يُرسل JSON.
	 * @throws ApiError إذا رُفض أو لم يصل.
	 */
	private function send( string $method, string $path, ?array $body = null ): string {
		$answer = wp_remote_request(
			DAHAB_EXPRESS_SERVER . '/v1/' . $path,
			array(
				'method'      => $method,
				'timeout'     => self::TIMEOUT,
				'redirection' => 0,
				'headers'     => array(
					'Authorization' => 'Bearer ' . $this->key,
					// ولو بلا جسم، فـcURL يكتب مكانه نوع النماذج ويرفضه السيرفر.
					'Content-Type'  => 'application/json',
				),
				'body'        => null === $body ? null : wp_json_encode( $body ),
			)
		);
		if ( is_wp_error( $answer ) ) {
			throw ApiError::no_connection( $answer->get_error_message() );
		}
		$status = (int) wp_remote_retrieve_response_code( $answer );
		$text   = wp_remote_retrieve_body( $answer );
		if ( $status < 200 || $status >= 300 ) {
			throw ApiError::from_answer( $status, json_decode( $text, true ) );
		}
		return $text;
	}

	/**
	 * @return array<string, mixed>
	 * @throws ApiError إذا لم يكن الجواب منا، كصفحة وسيط أجاب بـ200.
	 */
	private static function decoded( string $text ): array {
		$data = json_decode( $text, true );
		return is_array( $data ) ? $data : throw ApiError::from_answer( 502, null );
	}
}
