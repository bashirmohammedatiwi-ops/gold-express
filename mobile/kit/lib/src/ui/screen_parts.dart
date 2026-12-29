import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'perforated_edge.dart';
import 'screen.dart';
import 'theme.dart';

class ScreenHeader extends StatelessWidget {
  const ScreenHeader(this.screen, {super.key});
  final AppScreen screen;

  @override
  Widget build(BuildContext context) => screen.scrollBelow
      ? ColoredBox(color: context.palette.hero, child: _content(context))
      : screen.isBlue
      // الشاشة كلها بلونه، فلا حافة بينهما
      ? _content(context)
      : PerforatedEdge(
          // غامق في الليل أيضاً، فالكلام عليه أبيض
          color: screen.isAlarm ? Palette.day.bad : context.palette.hero,
          child: _content(context),
        );

  /// اسم طويل أو خط كبير بين زرين أو أكثر يتقطع في أسطر كثيرة، فينزل تحتها بعرض الشاشة
  bool _isNameBelow(BuildContext context) =>
      screen.heading == null &&
      screen.actions.length > 1 &&
      (screen.title.length > _longName || MediaQuery.textScalerOf(context).scale(1) > 1.3);

  static const _longName = 24;

  Widget _content(BuildContext context) {
    final onBack = screen.onBack;
    final isBelow = _isNameBelow(context);
    final name = Semantics(
      header: true,
      label: screen.heading == null ? null : screen.title,
      explicitChildNodes: screen.heading != null,
      child: screen.heading ?? _Name(screen.title, screen.subtitle),
    );
    return Ground(
      isBlue: true,
      child: SafeArea(
        bottom: false,
        child: ReadingColumn(
          padding: const EdgeInsets.fromLTRB(Shape.side, 12, Shape.side, 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              Row(
                spacing: 12,
                children: [
                  if (onBack != null) HeaderAction(LucideIcons.arrowRight, 'رجوع', onBack),
                  isBelow ? const Spacer() : Expanded(child: name),
                  ...screen.actions,
                ],
              ),
              if (isBelow) name,
              if (!screen.scrollBelow) ?screen.below,
            ],
          ),
        ),
      ),
    );
  }
}

class ScrollingHeaderBody extends StatelessWidget {
  const ScrollingHeaderBody(this.child, {super.key});
  final Widget child;

  @override
  Widget build(BuildContext context) => PerforatedEdge(
    color: context.palette.hero,
    child: Ground(
      isBlue: true,
      child: ReadingColumn(
        padding: const EdgeInsets.fromLTRB(Shape.side, 2, Shape.side, 10),
        child: child,
      ),
    ),
  );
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
    style: IconButton.styleFrom(
      backgroundColor: Ground.veil,
      shape: const RoundedRectangleBorder(borderRadius: Shape.control),
    ),
    icon: Icon(icon, size: 23, color: Palette.onHero),
  );
}

/// فعل في الرأس بكلمته، لما لا تقوله أيقونة
class HeaderWord extends StatelessWidget {
  const HeaderWord(this.label, this.onPressed, {super.key});
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => TextButton(
    style: TextButton.styleFrom(
      backgroundColor: Ground.veil,
      foregroundColor: Palette.onHero,
      minimumSize: const Size(46, 46),
      shape: RoundedRectangleBorder(borderRadius: Shape.control),
    ),
    onPressed: onPressed,
    child: Text(label, style: Texts.strong),
  );
}

/// على شاشة عريضة يبقى المحتوى عموداً يُقرأ
class ReadingColumn extends StatelessWidget {
  const ReadingColumn({super.key, required this.padding, this.minHeight, required this.child});
  static const widest = 620.0;

  final EdgeInsets padding;

  /// محتوى أقصر منه يتمدد إليه
  final double? minHeight;
  final Widget child;

  @override
  Widget build(BuildContext context) => Center(
    heightFactor: 1,
    child: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: widest, minHeight: minHeight ?? 0),
      child: minHeight == null
          ? Padding(padding: padding, child: child)
          : IntrinsicHeight(
              child: Padding(padding: padding, child: child),
            ),
    ),
  );
}

class ScreenFooter extends StatelessWidget {
  const ScreenFooter(this.children, {super.key, required this.isBlue});
  final List<Widget> children;
  final bool isBlue;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return DecoratedBox(
      decoration: BoxDecoration(color: isBlue ? palette.hero : palette.sand),
      child: SafeArea(
        top: false,
        child: ReadingColumn(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
          child: Ground(
            isBlue: isBlue,
            isFooter: true,
            child: Column(mainAxisSize: MainAxisSize.min, spacing: 10, children: children),
          ),
        ),
      ),
    );
  }
}
