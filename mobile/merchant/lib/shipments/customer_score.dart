import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

extension ScoreOrders on CustomerLookupScore {
  int get orders => received + refused + unreached;
  String get percent => '$grade%';
}

/// ما فعله الزبون بطلباته السابقة: الدرجة، ثم حلقة وأعدادها. التاجر يقرر، والدرجة لا تمنع شيئاً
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
      spacing: 14,
      children: [
        _Grade(score),
        _Counts(score),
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

class _Grade extends StatelessWidget {
  const _Grade(this.score);
  final CustomerLookupScore score;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.small.copyWith(color: context.palette.muted);
    final words = [
      if (score.level != ScoreLevel.callFirst)
        Text(
          score.grade == null ? score.level.label : 'زبون ${score.level.label}',
          style: Texts.strong,
        ),
      Text(_ordersText(score.orders), style: muted),
    ];
    if (score.grade == null) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: words);
    }
    // بخط كبير على هاتف ضيق تنزل الكلمة تحت الدرجة
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      spacing: 12,
      runSpacing: 6,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              score.percent,
              textDirection: TextDirection.ltr,
              semanticsLabel: 'الدرجة ${score.grade} بالمئة',
              style: Texts.figure.copyWith(fontSize: 44, height: 1.1),
            ),
            Text('الأحدث يُحسب أكثر', style: muted),
          ],
        ),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: words),
      ],
    );
  }
}

class _Counts extends StatelessWidget {
  const _Counts(this.score);
  final CustomerLookupScore score;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final parts = _partsOf(score, palette);
    return Row(
      spacing: 22,
      children: [
        ExcludeSemantics(
          child: CustomPaint(
            painter: _Ring([for (final (count, color, _) in parts) (count, color)]),
            child: SizedBox.square(
              dimension: 108,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    '${score.received}',
                    style: Texts.figure.copyWith(fontSize: 28, height: 1.1),
                  ),
                  Text(
                    'من ${score.orders}',
                    textScaler: TextScaler.noScaling,
                    style: Texts.small.copyWith(color: palette.muted),
                  ),
                ],
              ),
            ),
          ),
        ),
        Expanded(
          child: Column(
            spacing: 8,
            children: [
              for (final (count, color, label) in parts)
                MergeSemantics(
                  child: Row(
                    spacing: 9,
                    children: [
                      _Swatch(color),
                      Expanded(child: Text(label)),
                      Text('$count', style: Texts.strong),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Swatch extends StatelessWidget {
  const _Swatch(this.color);
  final Color color;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: color,
      borderRadius: const BorderRadius.all(Radius.circular(4)),
    ),
    child: const SizedBox.square(dimension: 12),
  );
}

/// قوس لكل نتيجة، من الأعلى، وبين كل قوسين فراغ صغير
class _Ring extends CustomPainter {
  const _Ring(this.parts);
  final List<(int, Color)> parts;

  static const _width = 12.0;
  static const _gap = 0.07;

  @override
  void paint(Canvas canvas, Size size) {
    final shown = parts.where((part) => part.$1 > 0).toList();
    final all = shown.fold(0, (sum, part) => sum + part.$1);
    final gap = shown.length > 1 ? _gap : 0.0;
    final circle = (Offset.zero & size).deflate(_width / 2);
    var from = -pi / 2;
    for (final (count, color) in shown) {
      final sweep = count / all * 2 * pi;
      canvas.drawArc(
        circle,
        from + gap / 2,
        sweep - gap,
        false,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = _width
          ..color = color,
      );
      from += sweep;
    }
  }

  @override
  bool shouldRepaint(_Ring old) => old.parts != parts;
}

/// الدرجة على سطر واحد، في خطوة المبلغ
class CustomerScoreLine extends StatelessWidget {
  const CustomerScoreLine(this.score, {super.key});
  final CustomerLookupScore score;

  @override
  Widget build(BuildContext context) => LineRow(
    mark: ExcludeSemantics(child: _Bar(score)),
    title: 'استلم ${score.received} من ${score.orders}',
    aside: score.grade == null
        ? const SizedBox.shrink()
        : Text(
            score.percent,
            textDirection: TextDirection.ltr,
            semanticsLabel: 'الدرجة ${score.grade} بالمئة',
            style: Texts.title,
          ),
  );
}

/// الحلقة نفسها على سطر
class _Bar extends StatelessWidget {
  const _Bar(this.score);
  final CustomerLookupScore score;

  @override
  Widget build(BuildContext context) => SizedBox(
    width: 76,
    height: 8,
    child: Row(
      spacing: 2,
      children: [
        for (final (count, color, _) in _partsOf(score, context.palette))
          if (count > 0)
            Expanded(
              flex: count,
              child: DecoratedBox(
                decoration: BoxDecoration(color: color, borderRadius: context.shape.pill),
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

String _ordersText(int count) => switch (count) {
  1 => 'طلب سابق واحد',
  2 => 'طلبان سابقان',
  _ when count % 100 >= 3 && count % 100 <= 10 => '$count طلبات سابقة',
  _ when count % 100 < 3 => '$count طلب سابق',
  _ => '$count طلباً سابقاً',
};
