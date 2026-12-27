import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'theme.dart';

/// عدد باسمه، ويفتح ما وراءه
class CountCard extends StatelessWidget {
  const CountCard(this.label, this.count, {super.key, required this.mark, required this.onTap});
  final String label;
  final int count;
  final Widget mark;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: true,
      child: Material(
        color: context.palette.wash,
        borderRadius: Shape.card,
        child: InkWell(
          borderRadius: Shape.card,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(13),
            child: Column(
              children: [
                mark,
                FittedBox(
                  child: Text(formatNumber(count), style: Texts.figure.copyWith(fontSize: 28)),
                ),
                Text(label, textAlign: TextAlign.center, style: Texts.small),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// العدد على الأزرق وما يعنيه بجانبه، يقرؤه التاجر من الجهة الأخرى للطاولة
class BigCount extends StatelessWidget {
  const BigCount(this.count, this.label, {super.key});
  final int count;
  final String label;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      spacing: 18,
      children: [
        Text(
          formatNumber(count),
          style: Texts.figure.copyWith(fontSize: 80, height: 1.1, color: Palette.onHero),
        ),
        Flexible(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 110),
            child: Text(
              label,
              style: Texts.strong.copyWith(fontSize: 19, height: 1.35, color: Palette.onHeroMuted),
            ),
          ),
        ),
      ],
    ),
  );
}
