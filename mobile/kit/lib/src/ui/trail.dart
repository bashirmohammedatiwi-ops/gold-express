import 'dart:math';

import 'package:material_ui/material_ui.dart';

import 'diamond.dart';
import 'theme.dart';

/// يومه في رأس الشاشة: معيّن لكل شحنة من اليمين. ما انتهى أبيض، والآن ذهبي، والباقي مفرّغ
class Trail extends StatelessWidget {
  const Trail({super.key, required this.done, required this.total});
  final int done;
  final int total;

  /// أكثر منها لا تُميز، فتُرسم بنسبتها والعدد مكتوب فوقها
  static const most = 20;

  /// كم معيّناً يُرسم، وأيها الآن
  static (int marks, int now) marksOf(int done, int total) => total <= most
      ? (total, done)
      : (most, done >= total ? most : min(most - 1, done * most ~/ total));

  @override
  Widget build(BuildContext context) {
    final (marks, now) = marksOf(done, total);
    return ExcludeSemantics(
      child: SizedBox(
        height: 46,
        width: double.infinity,
        child: CustomPaint(
          painter: _TrailPainter(marks: marks, now: now, ground: context.palette.hero),
        ),
      ),
    );
  }
}

class _TrailPainter extends CustomPainter {
  const _TrailPainter({required this.marks, required this.now, required this.ground});
  final int marks;
  final int now;
  final Color ground;

  static const _edge = 10.0;
  static const _wave = 11.0;

  @override
  void paint(Canvas canvas, Size size) {
    if (marks == 0) return;
    final step = marks == 1 ? 0.0 : (size.width - _edge * 2) / (marks - 1);
    final points = [
      for (var index = 0; index < marks; index++)
        Offset(size.width - _edge - index * step, size.height / 2 + sin(index * 1.15) * _wave),
    ];
    final line = Paint()
      ..color = Palette.onHero
      ..style = PaintingStyle.stroke
      ..strokeWidth = 4
      ..strokeCap = StrokeCap.round;
    canvas.drawPath(_through(points.take(now + 1).toList()), line);
    final left = _through(points.skip(now).toList());
    final dot = Paint()..color = Palette.onHero.withValues(alpha: 0.35);
    for (final part in left.computeMetrics()) {
      for (var at = 9.0; at < part.length; at += 9) {
        canvas.drawCircle(part.getTangentForOffset(at)!.position, 2, dot);
      }
    }
    for (final (index, at) in points.indexed) {
      if (index == now) {
        Diamond.draw(canvas, at, 18, Paint()..color = Palette.gold);
      } else if (index < now) {
        Diamond.draw(canvas, at, 9, Paint()..color = Palette.onHero);
      } else {
        Diamond.draw(canvas, at, 9, Paint()..color = ground);
        Diamond.draw(
          canvas,
          at,
          9,
          Paint()
            ..color = Palette.onHero.withValues(alpha: 0.7)
            ..style = PaintingStyle.stroke
            ..strokeWidth = 2,
        );
      }
    }
  }

  static Path _through(List<Offset> points) {
    final path = Path();
    for (final (index, at) in points.indexed) {
      if (index == 0) {
        path.moveTo(at.dx, at.dy);
      } else {
        final middle = (points[index - 1].dx + at.dx) / 2;
        path.cubicTo(middle, points[index - 1].dy, middle, at.dy, at.dx, at.dy);
      }
    }
    return path;
  }

  @override
  bool shouldRepaint(_TrailPainter old) =>
      marks != old.marks || now != old.now || ground != old.ground;
}
