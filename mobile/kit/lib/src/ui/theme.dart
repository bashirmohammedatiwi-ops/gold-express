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
    required this.wash,
    required this.back,
    required this.backWash,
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
    wash: Color(0xFFFFFFFF),
    back: Color(0xFF7A4E00),
    backWash: Color(0xFFFDF0CC),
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
    wash: Color(0xFF161C4C),
    back: Color(0xFFFFD070),
    backWash: Color(0xFF3B3322),
  );
  static const routeDay = Palette(
    sand: Color(0xFFFFFFFF),
    panel: Color(0xFFFFFFFF),
    field: Color(0xFFFFFFFF),
    line: Color(0xFFDFE3F6),
    controlLine: Color(0xFF8087B3),
    ink: Color(0xFF11163C),
    muted: Color(0xFF50567D),
    brand: Color(0xFF2F43C9),
    hero: Color(0xFF1F2E9E),
    tint: Color(0xFFE2E6FD),
    link: Color(0xFF1F2E9E),
    goldText: Color(0xFF7A4E00),
    goldWash: Color(0xFFFFF1CC),
    good: Color(0xFF0B6B43),
    goodWash: Color(0xFFDEF4E8),
    bad: Color(0xFFB3261C),
    badWash: Color(0xFFFDE7E4),
    wash: Color(0xFFF0F2FE),
    back: Color(0xFF95400A),
    backWash: Color(0xFFFDEADB),
  );
  static const routeNight = Palette(
    sand: Color(0xFF0B0F2E),
    panel: Color(0xFF182058),
    field: Color(0xFF182058),
    line: Color(0xFF2A3372),
    controlLine: Color(0xFF7F89CF),
    ink: Color(0xFFF1F3FF),
    muted: Color(0xFFB7BEEA),
    brand: Color(0xFF4A5DF0),
    hero: Color(0xFF1B2788),
    tint: Color(0xFF262F78),
    link: Color(0xFFB7C1FF),
    goldText: Color(0xFFFFD276),
    goldWash: Color(0xFF3A3226),
    good: Color(0xFF7BE0B0),
    goodWash: Color(0xFF12393A),
    bad: Color(0xFFFFAAA1),
    badWash: Color(0xFF472244),
    wash: Color(0xFF151B49),
    back: Color(0xFFFFB985),
    backWash: Color(0xFF432C3D),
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

  /// لوح على خلفية بيضاء، بدل البطاقة وظلها
  final Color wash;

  /// للرواجع وحدها
  final Color back;
  final Color backWash;

  @override
  Palette copyWith() => this;

  /// النهار والليل لوحتان مختارتان، ولا لون بينهما
  @override
  Palette lerp(Palette? other, double t) => t < 0.5 ? this : other ?? this;
}

/// زوايا القطع، وهل البطاقات ألواح بلا ظل تحت رأس حافته مثقبة
class Shape extends ThemeExtension<Shape> {
  const Shape({
    required this.control,
    required this.card,
    required this.pill,
    required this.action,
    required this.side,
    this.sheet,
    this.isFlat = false,
  });

  static const cards = Shape(
    control: BorderRadius.all(Radius.circular(11)),
    card: BorderRadius.all(Radius.circular(16)),
    pill: BorderRadius.all(Radius.circular(7)),
    action: BorderRadius.all(Radius.circular(11)),
    side: 18,
  );
  static const route = Shape(
    control: BorderRadius.all(Radius.circular(14)),
    card: BorderRadius.all(Radius.circular(20)),
    pill: BorderRadius.all(Radius.circular(8)),
    action: BorderRadius.all(Radius.circular(18)),
    sheet: BorderRadius.vertical(top: Radius.circular(28)),
    side: 16,
    isFlat: true,
  );

  final BorderRadius control;
  final BorderRadius card;
  final BorderRadius pill;

  /// الزر الثابت أسفل الشاشة
  final BorderRadius action;

  /// غائبة تعني زوايا فلاتر
  final BorderRadius? sheet;

  /// بين المحتوى وحافة الشاشة
  final double side;
  final bool isFlat;

  @override
  Shape copyWith() => this;

  @override
  Shape lerp(Shape? other, double t) => t < 0.5 ? this : other ?? this;
}

/// شكل التطبيق كله. route في تطبيق المندوب وحده، وعندما يأخذه تطبيق التاجر يُحذف الأول
enum Look {
  cards(Palette.day, Palette.night, Shape.cards),
  route(Palette.routeDay, Palette.routeNight, Shape.route);

  const Look(this.day, this.night, this.shape);
  final Palette day;
  final Palette night;
  final Shape shape;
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
  Shape get shape => Theme.of(this).extension<Shape>()!;
}

ThemeData themeOf(Brightness brightness, [Look look = Look.cards]) {
  final isDay = brightness == Brightness.light;
  final palette = isDay ? look.day : look.night;
  final base = ThemeData(brightness: brightness, fontFamily: _sans);
  return base.copyWith(
    extensions: [palette, look.shape],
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
      shape: RoundedRectangleBorder(borderRadius: look.shape.control),
    ),
  );
}
