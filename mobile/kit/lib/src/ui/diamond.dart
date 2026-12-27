import 'dart:math';

import 'package:material_ui/material_ui.dart';

/// معيّن الاسم: زر المسح، وعلامة الدرب، وخلفية الأيقونة. side ضلعه قبل أن يدور
class Diamond extends StatelessWidget {
  const Diamond({
    super.key,
    required this.side,
    required this.color,
    this.edge,
    this.shadows,
    this.child,
  });
  final double side;
  final Color color;
  final BorderSide? edge;
  final List<BoxShadow>? shadows;
  final Widget? child;

  /// ضلعه إلى زاويته في كل حجم
  static const _roundness = 0.22;

  @override
  Widget build(BuildContext context) => Stack(
    alignment: Alignment.center,
    children: [
      Transform.rotate(
        angle: pi / 4,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: color,
            border: switch (edge) {
              final edge? => Border.fromBorderSide(edge),
              null => null,
            },
            borderRadius: BorderRadius.circular(side * _roundness),
            boxShadow: shadows,
          ),
          child: SizedBox.square(dimension: side),
        ),
      ),
      ?child,
    ],
  );

  /// للرسامين: المعيّن نفسه على لوحتهم
  static void draw(Canvas canvas, Offset at, double side, Paint paint) {
    canvas
      ..save()
      ..translate(at.dx, at.dy)
      ..rotate(pi / 4)
      ..drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromCenter(center: Offset.zero, width: side, height: side),
          Radius.circular(side * _roundness),
        ),
        paint,
      )
      ..restore();
  }
}
