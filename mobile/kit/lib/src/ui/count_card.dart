import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'card.dart';
import 'theme.dart';

/// عدد باسمه، ويفتح ما وراءه
class CountCard extends StatelessWidget {
  const CountCard(this.label, this.count, {super.key, required this.onTap});
  final String label;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: true,
      child: Material(
        color: context.palette.panel,
        borderRadius: context.shape.card,
        child: InkWell(
          borderRadius: context.shape.card,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(13),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(formatNumber(count), style: Texts.figure.copyWith(fontSize: 25)),
                Text(label, style: Texts.small.copyWith(color: context.palette.muted)),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// الرقم الذي يُعدّ عليه، يُقرأ من بعيد
class CountedCard extends StatelessWidget {
  const CountedCard(this.count, this.label, {super.key});
  final int count;
  final String label;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: AppCard(
      spacing: 0,
      children: [
        Text(
          formatNumber(count),
          textAlign: TextAlign.center,
          style: Texts.figure.copyWith(fontSize: 58),
        ),
        Text(label, textAlign: TextAlign.center, style: Texts.strong),
      ],
    ),
  );
}
