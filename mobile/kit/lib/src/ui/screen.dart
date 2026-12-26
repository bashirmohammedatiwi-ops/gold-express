import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// شاشة كاملة: رأس أزرق فيه اسمها، ومحتوى تدخل أول بطاقة منه تحت الرأس، وزرها ثابت أسفلها
class AppScreen extends StatelessWidget {
  const AppScreen({
    super.key,
    required this.title,
    this.subtitle,
    this.onBack,
    this.actions = const [],
    this.startsWithCard = true,
    this.onRefresh,
    this.footer = const [],
    required this.children,
  });

  final String title;
  final String? subtitle;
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
    final palette = context.palette;
    final onRefresh = this.onRefresh;
    Widget body = SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      child: Stack(
        children: [
          if (startsWithCard)
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              height: _lap,
              child: ColoredBox(color: palette.hero),
            ),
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
    );
    if (onRefresh != null) {
      body = RefreshIndicator(onRefresh: onRefresh, child: body);
    }
    return Scaffold(
      // الرسالة العابرة تظهر فوق الزر الثابت لا عليه
      bottomNavigationBar: footer.isEmpty ? null : _Footer(footer),
      body: Column(
        children: [
          _Header(title: title, subtitle: subtitle, onBack: onBack, actions: actions),
          Expanded(child: body),
        ],
      ),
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
  const _Header({
    required this.title,
    required this.subtitle,
    required this.onBack,
    required this.actions,
  });
  final String title;
  final String? subtitle;
  final VoidCallback? onBack;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: context.palette.hero,
    child: SafeArea(
      bottom: false,
      child: _Centered(
        padding: EdgeInsets.fromLTRB(10, 12, onBack == null ? 20 : 10, 10),
        child: Row(
          spacing: 4,
          children: [
            if (onBack != null) HeaderAction(LucideIcons.arrowRight, 'رجوع', onBack),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    header: true,
                    child: Text(title, style: Texts.title.copyWith(color: Palette.onHero)),
                  ),
                  if (subtitle case final subtitle?)
                    Text(subtitle, style: Texts.small.copyWith(color: Palette.onHeroMuted)),
                ],
              ),
            ),
            ...actions,
          ],
        ),
      ),
    ),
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
