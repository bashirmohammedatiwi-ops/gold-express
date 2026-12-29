import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// رسم زخرفي ثابت، لا صورة شبكية ولا مؤقّت أثناء التمرير.
class ParcelRoute extends StatelessWidget {
  const ParcelRoute({super.key});

  @override
  Widget build(BuildContext context) => const ExcludeSemantics(
    child: RepaintBoundary(
      child: SizedBox(
        height: 94,
        child: CustomPaint(size: Size(180, 94), painter: _RoutePainter()),
      ),
    ),
  );
}

class _RoutePainter extends CustomPainter {
  const _RoutePainter();

  @override
  void paint(Canvas canvas, Size size) {
    final scale = (size.width / 180).clamp(0.0, size.height / 94);
    canvas
      ..save()
      ..translate(0, (size.height - scale * 94) / 2)
      ..scale(scale);
    final line = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5
      ..strokeCap = StrokeCap.round
      ..color = Palette.onHeroMuted.withValues(alpha: 0.72);
    final route = Path()
      ..moveTo(14, 59)
      ..cubicTo(-7, 81, 70, 93, 65, 68)
      ..cubicTo(55, 27, 156, 95, 162, 46)
      ..cubicTo(164, 26, 118, 32, 146, 20);
    for (final metric in route.computeMetrics()) {
      for (double at = 0; at < metric.length; at += 7) {
        canvas.drawPath(metric.extractPath(at, at + 3), line);
      }
    }
    final fill = Paint();
    void face(List<Offset> points, Color color) =>
        canvas.drawPath(Path()..addPolygon(points, true), fill..color = color);
    const paper = Palette.onHero;
    const gold = Palette.gold;
    const edge = Palette.onHeroMuted;
    const ink = Palette.onGold;
    canvas.drawOval(const Rect.fromLTWH(40, 73, 89, 12), fill..color = ink.withValues(alpha: .32));
    // طرد مطوي مع شريط ذهبي وملصق على وجهه.
    face(const [Offset(44, 27), Offset(87, 11), Offset(124, 28), Offset(82, 46)], paper);
    face(const [Offset(44, 27), Offset(82, 46), Offset(82, 83), Offset(44, 63)], edge);
    face(const [Offset(82, 46), Offset(124, 28), Offset(124, 64), Offset(82, 83)], gold);
    face(const [Offset(58, 34), Offset(101, 17.5), Offset(111, 22), Offset(68, 39)], gold);
    face(const [Offset(58, 34), Offset(68, 39), Offset(68, 53), Offset(58, 48)], gold);
    face(const [Offset(89, 51), Offset(111, 42), Offset(111, 56), Offset(89, 65)], paper);
    for (final x in [93.0, 95.0, 99.0, 101.0, 104.0, 107.0]) {
      final y = 53 - (x - 93) * .41;
      canvas.drawLine(
        Offset(x, y),
        Offset(x, y + 7),
        line
          ..color = ink
          ..strokeWidth = x == 99 ? 2 : 1,
      );
    }
    final pin = Path()
      ..moveTo(146, 22)
      ..cubicTo(142, 17, 137, 13, 137, 9)
      ..cubicTo(137, -2.5, 155, -2.5, 155, 9)
      ..cubicTo(155, 13, 151, 17, 146, 22)
      ..close();
    canvas.drawPath(pin, fill..color = gold);
    canvas.drawCircle(const Offset(146, 9), 3, fill..color = ink);
    canvas.drawCircle(const Offset(14, 59), 4, fill..color = gold);
    for (final point in const [Offset(27, 20), Offset(138, 76)]) {
      canvas.drawLine(
        point - const Offset(3, 0),
        point + const Offset(3, 0),
        line
          ..color = paper
          ..strokeWidth = 1.5,
      );
      canvas.drawLine(point - const Offset(0, 3), point + const Offset(0, 3), line);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(_RoutePainter oldDelegate) => false;
}
