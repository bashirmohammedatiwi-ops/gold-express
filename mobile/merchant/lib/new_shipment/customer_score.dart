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

/// الحلقة وفيها كم استلم من طلباته، وبجانبها درجته
class _Grade extends StatelessWidget {
  const _Grade(this.score);
  final CustomerLookupScore score;

  static const _side = 108.0;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.small.copyWith(color: context.palette.muted);
    return Row(
      spacing: 20,
      children: [
        Semantics(
          label: 'استلم ${score.received} من ${score.orders}',
          excludeSemantics: true,
          child: CustomPaint(
            painter: _Ring([
              for (final (count, color, _) in _partsOf(score, context.palette)) (count, color),
            ]),
            child: SizedBox.square(
              dimension: _side,
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    '${score.received}',
                    style: Texts.figure.copyWith(fontSize: 28, height: 1.1),
                  ),
                  Text('من ${score.orders}', textScaler: TextScaler.noScaling, style: muted),
                ],
              ),
            ),
          ),
        ),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (score.grade != null)
                Text(
                  score.percent,
                  textDirection: TextDirection.ltr,
                  semanticsLabel: 'الدرجة ${score.grade} بالمئة',
                  style: Texts.figure.copyWith(fontSize: 42, height: 1.15),
                ),
              // «اتصل به قبل الإرسال» سطر وحده تحتها
              if (score.level != ScoreLevel.callFirst)
                Text(
                  score.grade == null ? score.level.label : 'زبون ${score.level.label}',
                  style: Texts.strong,
                ),
              if (score.grade != null) Text('الأحدث يُحسب أكثر', style: muted),
            ],
          ),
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

/// الدرجة على سطر واحد، مع ما قُرئ من الرسالة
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
