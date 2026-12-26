<?php
/**
 * كل نص يراه صاحب المتجر أو زبونه له ترجمة عربية، والملفان من مصدر واحد.
 *
 * @package DahabExpress
 */

namespace DahabExpress\Tests;

use PHPUnit\Framework\TestCase;

final class TextsTest extends TestCase {
	private const FOLDER = __DIR__ . '/../dahab-express/';

	/** @return array<string, string> */
	private static function translated(): array {
		return ( require self::FOLDER . 'languages/dahab-express-ar.l10n.php' )['messages'];
	}

	public function test_every_text_is_translated(): void {
		$source = implode( '', array_map( 'file_get_contents', (array) glob( self::FOLDER . 'includes/*.php' ) ) );
		preg_match_all( "/(?:__|_e)\\(\\s*'([^']+)',\\s*'dahab-express'/", $source, $found );
		$this->assertGreaterThan( 50, count( $found[1] ) );
		$this->assertSame( array(), array_values( array_diff( $found[1], array_keys( self::translated() ) ) ) );
	}

	public function test_the_compiled_file_is_the_written_one(): void {
		$written = (string) file_get_contents( self::FOLDER . 'languages/dahab-express-ar.po' );
		preg_match_all( '/^msgid "(.+)"\nmsgstr "(.+)"$/m', $written, $found );
		$this->assertEquals( array_combine( $found[1], $found[2] ), self::translated() );
	}

	public function test_an_arabic_shop_reads_arabic(): void {
		$arabic = static fn(): string => 'ar';
		add_filter( 'plugin_locale', $arabic );
		add_filter( 'pre_determine_locale', $arabic );
		\DahabExpress\Plugin::load_texts();
		$text = __( 'Print the label', 'dahab-express' );
		remove_filter( 'plugin_locale', $arabic );
		remove_filter( 'pre_determine_locale', $arabic );
		unload_textdomain( 'dahab-express', true );
		$this->assertSame( 'اطبع الملصق', $text );
	}
}
