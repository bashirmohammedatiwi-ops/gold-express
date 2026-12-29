import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// ما تشترك فيه خطوات «شحنة جديدة»: اسمها، وأين هو من الثلاث
class StepFrame extends StatelessWidget {
  const StepFrame({
    super.key,
    this.title = 'شحنة جديدة',
    this.subtitle,
    required this.at,
    this.isBlue = true,
    this.actions = const [],
    this.onBack,
    this.footer = const [],
    required this.children,
  });
  final String title;
  final String? subtitle;

  /// null: شاشة جانبية ليست من الثلاث
  final int? at;
  final bool isBlue;
  final List<Widget> actions;
  final VoidCallback? onBack;
  final List<Widget> footer;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: title,
    subtitle: subtitle,
    isBlue: isBlue,
    actions: actions,
    onBack: onBack,
    below: switch (at) {
      final at? => _ShipmentProgress(at),
      null => null,
    },
    footer: footer,
    children: children,
  );
}

/// تبقى الخطوة الحالية مقروءة حتى عند تكبير الخط، بلا تصغير للنص.
class _ShipmentProgress extends StatelessWidget {
  const _ShipmentProgress(this.at);
  final int at;

  static const _steps = [
    ('الهاتف', LucideIcons.phone),
    ('الزبون', LucideIcons.mapPin),
    ('المبلغ', LucideIcons.wallet),
  ];

  @override
  Widget build(BuildContext context) {
    final label = 'الخطوة ${at + 1} من ${_steps.length}: ${_steps[at].$1}';
    final large = MediaQuery.textScalerOf(context).scale(14) > 18;
    return Semantics(
      label: label,
      excludeSemantics: true,
      child: large
          ? Text(
              label,
              style: Texts.small.copyWith(color: Palette.onHero, fontWeight: FontWeight.w700),
            )
          : Row(
              spacing: 6,
              children: [
                for (var i = 0; i < _steps.length; i++) ...[
                  if (i > 0)
                    SizedBox(
                      width: 12,
                      child: ColoredBox(
                        color: i <= at ? Palette.gold : Palette.onHero.withValues(alpha: 0.3),
                        child: const SizedBox(height: 2),
                      ),
                    ),
                  Expanded(flex: i == at ? 11 : 9, child: _stage(i)),
                ],
              ],
            ),
    );
  }

  Widget _stage(int index) {
    final (label, icon) = _steps[index];
    final current = index == at;
    final color = current ? Palette.onGold : Palette.onHeroMuted;
    return DecoratedBox(
      decoration: BoxDecoration(color: current ? Palette.gold : null, borderRadius: Shape.control),
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: current ? 9 : 0),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          spacing: 5,
          children: [
            Icon(
              index < at ? LucideIcons.check : icon,
              size: 15,
              color: index < at ? Palette.gold : color,
            ),
            Flexible(
              child: Text(
                label,
                style: Texts.small.copyWith(
                  color: color,
                  fontWeight: current ? FontWeight.w700 : FontWeight.w500,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
