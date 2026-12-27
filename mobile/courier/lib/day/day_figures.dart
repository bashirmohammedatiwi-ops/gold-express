import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// رقم واحد يملأ الوصل، وبجانبه اسمه
class HugeCount extends StatelessWidget {
  const HugeCount(this.count, this.label, {super.key});
  final int count;
  final String label;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: FittedBox(
      fit: BoxFit.scaleDown,
      alignment: AlignmentDirectional.centerStart,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.baseline,
        textBaseline: TextBaseline.alphabetic,
        spacing: 12,
        children: [
          Text('$count', style: Texts.figure.copyWith(fontSize: 88, height: 1.1)),
          Text(label, style: Texts.strong.copyWith(fontSize: 20)),
        ],
      ),
    ),
  );
}

/// عددان متجاوران في لوحين
class CountPair extends StatelessWidget {
  const CountPair(this.first, this.second, {super.key});
  final (int, String) first;
  final (int, String) second;

  @override
  Widget build(BuildContext context) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        for (final (count, label) in [first, second])
          Expanded(
            child: MergeSemantics(
              child: AppCard(
                padding: const EdgeInsets.all(14),
                spacing: 0,
                children: [
                  Text('$count', style: Texts.figure.copyWith(fontSize: 26)),
                  Text(label, style: Texts.body.copyWith(color: context.palette.muted)),
                ],
              ),
            ),
          ),
      ],
    ),
  );
}

/// سطر في وصل: اسمه وقيمته. بخط كبير تنزل القيمة تحت اسمها
class FactLine extends StatelessWidget {
  const FactLine(this.label, this.value, {super.key});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        spacing: 12,
        children: [
          Text(label, style: Texts.body.copyWith(color: context.palette.muted)),
          Text(value, style: Texts.strong),
        ],
      ),
    ),
  );
}
