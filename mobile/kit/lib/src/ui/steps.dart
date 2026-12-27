import 'dart:math';

import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// أين نحن من خطوات قليلة، في الرأس الأزرق. من كبّر خطه يرى اسم خطوته وحدها
class StepsLine extends StatelessWidget {
  const StepsLine(this.names, {super.key, required this.at});
  final List<String> names;
  final int at;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'الخطوة ${at + 1} من ${names.length}: ${names[at]}',
    excludeSemantics: true,
    child: Row(
      spacing: 9,
      children: [
        for (final (index, name) in names.indexed) ...[
          if (index > 0) Expanded(child: _Path(isPast: index <= at)),
          _Diamond(isPast: index < at, isNow: index == at),
          if (index == at || MediaQuery.textScalerOf(context).scale(1) <= 1.3)
            Text(
              name,
              style: Texts.small.copyWith(
                color: index <= at ? Palette.onHero : Palette.onHeroMuted,
                fontWeight: index == at ? FontWeight.w700 : FontWeight.w500,
              ),
            ),
        ],
      ],
    ),
  );
}

class _Path extends StatelessWidget {
  const _Path({required this.isPast});
  final bool isPast;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: Palette.onHero.withValues(alpha: isPast ? 1 : 0.35),
    child: const SizedBox(height: 2),
  );
}

/// معيّن الهوية: ذهبي للخطوة الحالية، وممتلئ لما مضى
class _Diamond extends StatelessWidget {
  const _Diamond({required this.isPast, required this.isNow});
  final bool isPast;
  final bool isNow;

  @override
  Widget build(BuildContext context) => Transform.rotate(
    angle: pi / 4,
    child: DecoratedBox(
      decoration: BoxDecoration(
        color: isNow
            ? Palette.gold
            : isPast
            ? Palette.onHero
            : null,
        border: isNow || isPast
            ? null
            : Border.all(color: Palette.onHero.withValues(alpha: 0.7), width: 1.6),
        borderRadius: const BorderRadius.all(Radius.circular(1)),
      ),
      child: SizedBox.square(dimension: isNow ? 13 : 10),
    ),
  );
}
