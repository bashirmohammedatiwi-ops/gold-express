import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'perforated_edge.dart';
import 'screen.dart';
import 'theme.dart';

class ScreenHeader extends StatelessWidget {
  const ScreenHeader(this.screen, {super.key});
  final AppScreen screen;

  /// الزر فيه فراغه، فيقترب من الحافة
  double _edge({required bool hasButton}) => hasButton ? 10 : 18;

  @override
  Widget build(BuildContext context) => switch (context.shape) {
    Shape(isFlat: true) when screen.isBlue => BluePiece(child: _content(context, edge: 16)),
    Shape(isFlat: true) => PerforatedEdge(
      // غامق في الليل أيضاً، فالكلام عليه أبيض
      color: screen.isAlarm ? Look.route.day.bad : context.palette.hero,
      child: _content(context, edge: 16),
    ),
    _ => BluePiece(child: _content(context)),
  };

  /// اسم طويل أو خط كبير بين زرين أو أكثر يتقطع في أسطر كثيرة، فينزل تحتها بعرض الشاشة
  bool _isNameBelow(BuildContext context) =>
      screen.heading == null &&
      screen.actions.length > 1 &&
      (screen.title.length > _longName || MediaQuery.textScalerOf(context).scale(1) > 1.3);

  static const _longName = 24;

  /// edge غائبة: يقترب الزر من الحافة بمقدار فراغه
  Widget _content(BuildContext context, {double? edge}) {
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
          padding: EdgeInsets.fromLTRB(
            edge ?? _edge(hasButton: screen.actions.isNotEmpty),
            12,
            edge ?? _edge(hasButton: onBack != null),
            10,
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              Row(
                spacing: edge == null ? 4 : 12,
                children: [
                  if (onBack != null) HeaderAction(LucideIcons.arrowRight, 'رجوع', onBack),
                  isBelow ? const Spacer() : Expanded(child: name),
                  ...screen.actions,
                ],
              ),
              if (isBelow) name,
              if (screen.below case final below?)
                // بعرض المحتوى تحته
                Padding(
                  padding: EdgeInsetsDirectional.only(
                    start: onBack == null || edge != null ? 0 : 8,
                    end: screen.actions.isEmpty || edge != null ? 0 : 8,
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
    style: context.shape.isFlat
        ? IconButton.styleFrom(
            backgroundColor: Ground.veil,
            shape: RoundedRectangleBorder(borderRadius: context.shape.control),
          )
        : null,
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
      shape: RoundedRectangleBorder(borderRadius: context.shape.control),
    ),
    onPressed: onPressed,
    child: Text(label, style: Texts.strong),
  );
}

/// قطعة من أزرق الرأس. تزيد عن حافتها قليلاً، فلا يظهر خط فاتح بينها وبين القطعة التي بعدها
class BluePiece extends StatelessWidget {
  const BluePiece({super.key, this.child});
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
      decoration: context.shape.isFlat
          ? BoxDecoration(color: isBlue ? palette.hero : palette.sand)
          : BoxDecoration(
              color: palette.panel,
              border: Border(top: BorderSide(color: palette.line)),
            ),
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
