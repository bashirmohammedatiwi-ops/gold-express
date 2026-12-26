import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// شاشة كاملة: رأس أزرق فيه اسمها، ومحتوى تدخل أول بطاقة منه تحت الرأس، وزرها ثابت أسفلها
class AppScreen extends StatelessWidget {
  const AppScreen({
    super.key,
    required this.title,
    this.subtitle,
    this.heading,
    this.below,
    this.hero,
    this.onBack,
    this.actions = const [],
    this.startsWithCard = true,
    this.onRefresh,
    this.footer = const [],
    required this.children,
  });

  final String title;
  final String? subtitle;

  /// بدل الاسم في الرأس، كخانة البحث. الاسم يبقى لقارئ الشاشة
  final Widget? heading;

  /// تحت الاسم وفي الرأس نفسه
  final Widget? below;

  /// أهم ما في الشاشة، على أزرق الرأس. ينزلق مع المحتوى فلا يضيق المكان عند الكتابة
  final Widget? hero;
  final VoidCallback? onBack;
  final List<Widget> actions;
  final bool startsWithCard;
  final Future<void> Function()? onRefresh;
  final List<Widget> footer;
  final List<Widget> children;

  /// مقدار دخول أول بطاقة تحت الرأس
  static const _lap = 40.0;

  /// على شاشة عريضة يبقى المحتوى عموداً يُقرأ
  static const _widest = 620.0;

  @override
  Widget build(BuildContext context) {
    final onRefresh = this.onRefresh;
    Widget body = SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      clipBehavior: Clip.none,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (hero case final hero?)
            _Blue(
              child: _Centered(padding: const EdgeInsets.fromLTRB(18, 4, 18, 12), child: hero),
            ),
          Stack(
            children: [
              if (startsWithCard)
                Positioned(top: 0, left: 0, right: 0, height: _lap, child: const _Blue()),
              _Centered(
                padding: EdgeInsets.fromLTRB(18, startsWithCard ? 8 : 18, 18, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 14,
                  children: children,
                ),
              ),
            ],
          ),
        ],
      ),
    );
    if (onRefresh != null) {
      body = RefreshIndicator(onRefresh: onRefresh, child: body);
    }
    return Scaffold(
      // الرسالة العابرة تظهر فوق الزر الثابت لا عليه
      bottomNavigationBar: footer.isEmpty ? null : _Footer(footer),
      body: Column(
        children: [
          _Header(this),
          Expanded(
            child: ClipRect(clipper: const _BesideOnly(), child: body),
          ),
        ],
      ),
    );
  }
}

/// يقص ما فوق المحتوى وتحته، ويترك بكسلاً على جانبيه، فلا يبقى خط فاتح على حافة الأزرق
class _BesideOnly extends CustomClipper<Rect> {
  const _BesideOnly();

  @override
  Rect getClip(Size size) => Rect.fromLTRB(-1, 0, size.width + 1, size.height);

  @override
  bool shouldReclip(_BesideOnly oldClipper) => false;
}

/// قطعة من أزرق الرأس. تزيد عن حافتها قليلاً، فلا يظهر خط فاتح بينها وبين القطعة التي بعدها
class _Blue extends StatelessWidget {
  const _Blue({this.child});
  final Widget? child;

  @override
  Widget build(BuildContext context) {
    final color = context.palette.hero;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: color,
        boxShadow: [BoxShadow(color: color, spreadRadius: 1)],
      ),
      child: child,
    );
  }
}

class _Centered extends StatelessWidget {
  const _Centered({required this.padding, required this.child});
  final EdgeInsets padding;
  final Widget child;

  @override
  Widget build(BuildContext context) => Center(
    heightFactor: 1,
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: AppScreen._widest),
      child: Padding(padding: padding, child: child),
    ),
  );
}

class _Header extends StatelessWidget {
  const _Header(this.screen);
  final AppScreen screen;

  /// الزر فيه فراغه، فيقترب من الحافة
  static double _edge({required bool hasButton}) => hasButton ? 10 : 18;

  @override
  Widget build(BuildContext context) {
    final onBack = screen.onBack;
    return _Blue(
      child: SafeArea(
        bottom: false,
        child: _Centered(
          padding: EdgeInsets.fromLTRB(
            _edge(hasButton: screen.actions.isNotEmpty),
            12,
            _edge(hasButton: onBack != null),
            10,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              Row(
                spacing: 4,
                children: [
                  if (onBack != null) HeaderAction(LucideIcons.arrowRight, 'رجوع', onBack),
                  Expanded(
                    child: Semantics(
                      header: true,
                      label: screen.heading == null ? null : screen.title,
                      explicitChildNodes: screen.heading != null,
                      child: screen.heading ?? _Name(screen.title, screen.subtitle),
                    ),
                  ),
                  ...screen.actions,
                ],
              ),
              if (screen.below case final below?)
                // بعرض المحتوى تحته
                Padding(
                  padding: EdgeInsetsDirectional.only(
                    start: onBack == null ? 0 : 8,
                    end: screen.actions.isEmpty ? 0 : 8,
                  ),
                  child: below,
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Name extends StatelessWidget {
  const _Name(this.title, this.subtitle);
  final String title;
  final String? subtitle;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    // ذيل الياء في الاسم لا يلمس ما تحته
    spacing: 4,
    children: [
      Text(title, style: Texts.title.copyWith(color: Palette.onHero)),
      if (subtitle case final subtitle?)
        Text(subtitle, style: Texts.small.copyWith(color: Palette.onHeroMuted)),
    ],
  );
}

class HeaderAction extends StatelessWidget {
  const HeaderAction(this.icon, this.label, this.onPressed, {super.key});
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
    onPressed: onPressed,
    tooltip: label,
    constraints: const BoxConstraints.tightFor(width: 46, height: 46),
    icon: Icon(icon, size: 23, color: Palette.onHero),
  );
}

class _Footer extends StatelessWidget {
  const _Footer(this.children);
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: context.palette.panel,
      border: Border(top: BorderSide(color: context.palette.line)),
    ),
    child: SafeArea(
      top: false,
      child: _Centered(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
        child: Column(mainAxisSize: MainAxisSize.min, spacing: 10, children: children),
      ),
    ),
  );
}
