import 'package:material_ui/material_ui.dart';

/// رأس حافته السفلى مثقبة كحافة الوصل
class PerforatedEdge extends StatelessWidget {
  const PerforatedEdge({super.key, required this.color, required this.child});
  final Color color;
  final Widget child;

  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: _EdgePainter(color),
    child: Padding(
      padding: const EdgeInsets.only(bottom: _EdgePainter.depth),
      child: child,
    ),
  );
}

class _EdgePainter extends CustomPainter {
  const _EdgePainter(this.color);
  final Color color;

  static const depth = 8.0;
  static const _radius = 7.0;
  static const _step = 20.0;

  @override
  void paint(Canvas canvas, Size size) {
    final line = size.height - depth;
    final shape = Path()..addRect(Rect.fromLTRB(0, -1, size.width, line + 0.5));
    // من الوسط إلى الطرفين، فتتساوى الحافتان
    for (var away = 0.0; away <= size.width / 2 + _step; away += _step) {
      for (final x in {size.width / 2 - away, size.width / 2 + away}) {
        shape.addOval(Rect.fromCircle(center: Offset(x, line), radius: _radius));
      }
    }
    canvas
      ..clipRect(Offset.zero & size)
      ..drawPath(shape, Paint()..color = color);
  }

  @override
  bool shouldRepaint(_EdgePainter old) => color != old.color;
}
