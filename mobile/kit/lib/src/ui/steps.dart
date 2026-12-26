import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// أين نحن من خطوات قليلة، في الرأس الأزرق
class StepsLine extends StatelessWidget {
  const StepsLine(this.names, {super.key, required this.at});
  final List<String> names;
  final int at;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'الخطوة ${at + 1} من ${names.length}: ${names[at]}',
    excludeSemantics: true,
    child: Row(
      spacing: 8,
      children: [
        for (final (index, name) in names.indexed)
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 5,
              children: [
                DecoratedBox(
                  decoration: BoxDecoration(
                    color: index <= at ? Palette.gold : Palette.onHero.withValues(alpha: 0.25),
                    borderRadius: Corners.pill,
                  ),
                  child: const SizedBox(height: 4),
                ),
                Text(
                  name,
                  style: Texts.small.copyWith(
                    color: index == at ? Palette.onHero : Palette.onHeroMuted,
                    fontWeight: index == at ? FontWeight.w700 : FontWeight.w500,
                  ),
                ),
              ],
            ),
          ),
      ],
    ),
  );
}
