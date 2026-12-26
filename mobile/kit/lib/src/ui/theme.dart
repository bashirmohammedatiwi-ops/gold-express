import 'package:material_ui/material_ui.dart';

/// ألوان الهوية بأسمائها في اللوحة (apps/web/src/app/globals.css). لا لون مكتوب في شاشة
class Palette extends ThemeExtension<Palette> {
  const Palette({
    required this.sand,
    required this.panel,
    required this.field,
    required this.line,
    required this.controlLine,
    required this.ink,
    required this.muted,
    required this.brand,
    required this.hero,
    required this.tint,
    required this.link,
    required this.goldText,
    required this.goldWash,
    required this.good,
    required this.goodWash,
    required this.bad,
    required this.badWash,
  });

  static const day = Palette(
    sand: Color(0xFFF6F3EC),
    panel: Color(0xFFFFFFFF),
    field: Color(0xFFF6F4EE),
    line: Color(0xFFE9E5DB),
    controlLine: Color(0xFF857F72),
    ink: Color(0xFF12163A),
    muted: Color(0xFF4E5270),
    brand: Color(0xFF1F2E9E),
    hero: Color(0xFF1F2E9E),
    tint: Color(0xFFE8EBFC),
    link: Color(0xFF1F2E9E),
    goldText: Color(0xFF7A4E00),
    goldWash: Color(0xFFFDF0CC),
    good: Color(0xFF0F6B45),
    goodWash: Color(0xFFDFF2E8),
    bad: Color(0xFFB0271D),
    badWash: Color(0xFFFBE6E3),
  );
  static const night = Palette(
    sand: Color(0xFF101540),
    panel: Color(0xFF161C4C),
    field: Color(0xFF10163F),
    line: Color(0xFF2B3370),
    controlLine: Color(0xFF7780C4),
    ink: Color(0xFFF0F2FD),
    muted: Color(0xFFB6BCE2),
    brand: Color(0xFF4557D6),
    hero: Color(0xFF1A2580),
    tint: Color(0xFF252E75),
    link: Color(0xFFB4BEFF),
    goldText: Color(0xFFFFD070),
    goldWash: Color(0xFF3B3322),
    good: Color(0xFF7ADBAD),
    goodWash: Color(0xFF143A3B),
    bad: Color(0xFFFFA79E),
    badWash: Color(0xFF472343),
  );

  /// لا تتغير ليلاً
  static const gold = Color(0xFFF2B01E);
  static const onGold = Color(0xFF12163A);
  static const onHero = Color(0xFFFFFFFF);
  static const onHeroMuted = Color(0xFFDCE1FB);

  final Color sand;
  final Color panel;
  final Color field;
  final Color line;
  final Color controlLine;
  final Color ink;
  final Color muted;
  final Color brand;
  final Color hero;
  final Color tint;
  final Color link;
  final Color goldText;
  final Color goldWash;
  final Color good;
  final Color goodWash;
  final Color bad;
  final Color badWash;

  @override
  Palette copyWith() => this;

  /// النهار والليل لوحتان مختارتان، ولا لون بينهما
  @override
  Palette lerp(Palette? other, double t) => t < 0.5 ? this : other ?? this;
}

abstract final class Corners {
  static const control = BorderRadius.all(Radius.circular(11));
  static const card = BorderRadius.all(Radius.circular(16));
  static const pill = BorderRadius.all(Radius.circular(7));
}

/// لا نص أصغر من 13. والخط مذكور في كل واحد، لأن الزر لا يرثه من الشاشة
abstract final class Texts {
  static const small = TextStyle(fontFamily: _sans, fontSize: 14, height: 1.5);
  static const body = TextStyle(fontFamily: _sans, fontSize: 16, height: 1.5);
  static const strong = TextStyle(
    fontFamily: _sans,
    fontSize: 17,
    height: 1.5,
    fontWeight: FontWeight.w700,
  );
  static const title = TextStyle(
    fontFamily: _display,
    fontSize: 21,
    height: 1.35,
    fontWeight: FontWeight.w700,
  );
  static const figure = TextStyle(
    fontFamily: _display,
    fontSize: 38,
    height: 1.2,
    fontWeight: FontWeight.w700,
  );
}

const _display = 'packages/dahab_kit/Alexandria';
const _sans = 'packages/dahab_kit/IBM Plex Sans Arabic';

extension PaletteOf on BuildContext {
  Palette get palette => Theme.of(this).extension<Palette>()!;
}

ThemeData themeOf(Brightness brightness) {
  final isDay = brightness == Brightness.light;
  final palette = isDay ? Palette.day : Palette.night;
  final base = ThemeData(brightness: brightness, fontFamily: _sans);
  return base.copyWith(
    extensions: [palette],
    scaffoldBackgroundColor: palette.sand,
    highlightColor: palette.tint,
    splashColor: palette.tint,
    hoverColor: palette.tint.withValues(alpha: 0.5),
    focusColor: palette.tint,
    colorScheme: base.colorScheme.copyWith(
      primary: palette.link,
      surface: palette.panel,
      onSurface: palette.ink,
      error: palette.bad,
    ),
    textTheme: base.textTheme
        .copyWith(bodyLarge: Texts.body, bodyMedium: Texts.body, bodySmall: Texts.small)
        .apply(bodyColor: palette.ink, displayColor: palette.ink, fontFamily: _sans),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? palette.panel : palette.controlLine,
      ),
      trackColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? palette.link : palette.field,
      ),
      trackOutlineColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected) ? palette.link : palette.controlLine,
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: Palette.day.ink,
      contentTextStyle: Texts.body.copyWith(color: Palette.onHero),
      shape: const RoundedRectangleBorder(borderRadius: Corners.control),
    ),
  );
}
