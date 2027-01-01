import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

extension ScoreOrders on CustomerLookupScore {
  int get orders => received + refused + unreached;
}

/// ما فعله الزبون بطلباته السابقة: كم استلم منها، ثم أعدادها. التاجر يقرر، والدرجة لا تمنع شيئاً
class CustomerScore extends StatelessWidget {
  const CustomerScore(this.score, {super.key});
  final CustomerLookupScore score;

  @override
  Widget build(BuildContext context) {
    if (score.orders == 0) return Text(score.level.label);
    final hint = switch (score.level) {
      ScoreLevel.fair => 'أكّد الموعد معه قبل الإرسال',
      ScoreLevel.callFirst => score.level.label,
      _ => null,
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 12,
          children: [
            Text('استلم ${score.received} من ${score.orders}', style: Texts.strong),
            if (score.grade case final grade?)
              Text(
                '$grade%',
                textDirection: TextDirection.ltr,
                semanticsLabel: 'الدرجة $grade بالمئة',
                style: Texts.figure.copyWith(
                  fontSize: 24,
                  height: 1.2,
                  color: grade > 75 ? context.palette.good : context.palette.goldText,
                ),
              ),
          ],
        ),
        ExcludeSemantics(child: _Bar(score)),
        if (score.received < score.orders) _Counts(score),
        if (hint != null)
          Row(
            spacing: 8,
            children: [
              Icon(LucideIcons.phone, size: 18, color: context.palette.goldText),
              Expanded(
                child: Text(hint, style: Texts.strong.copyWith(color: context.palette.goldText)),
              ),
            ],
          ),
      ],
    );
  }
}

/// معنى كل لون وعدده
class _Counts extends StatelessWidget {
  const _Counts(this.score);
  final CustomerLookupScore score;

  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.spaceBetween,
    spacing: 12,
    runSpacing: 6,
    children: [
      for (final (count, color, label) in _partsOf(score, context.palette))
        if (count > 0)
          Row(
            mainAxisSize: MainAxisSize.min,
            spacing: 8,
            children: [
              Diamond(side: 11, color: color),
              Text('$label $count', style: Texts.body),
            ],
          ),
    ],
  );
}

/// شريط من ألوان ما حدث، كل لون بقدر عدده
class _Bar extends StatelessWidget {
  const _Bar(this.score);
  final CustomerLookupScore score;

  @override
  Widget build(BuildContext context) => SizedBox(
    height: 8,
    child: Row(
      spacing: 2,
      children: [
        for (final (count, color, _) in _partsOf(score, context.palette))
          if (count > 0)
            Expanded(
              flex: count,
              child: DecoratedBox(
                decoration: BoxDecoration(color: color, borderRadius: Shape.pill),
                child: const SizedBox.expand(),
              ),
            ),
      ],
    ),
  );
}

List<(int, Color, String)> _partsOf(CustomerLookupScore score, Palette palette) => [
  (score.received, palette.good, 'استلم'),
  (score.refused, palette.bad, 'رفض'),
  (score.unreached, palette.goldText, 'لم يرد'),
];
