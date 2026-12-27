import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'theme.dart';

/// وصل: ورقة بيضاء، ثم خط ثقوب، ثم كعب فيه المبلغ
class Ticket extends StatelessWidget {
  const Ticket({super.key, required this.children, required this.stub});
  final List<Widget> children;
  final Widget stub;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return _TicketPaper(
      color: palette.panel,
      dots: palette.controlLine,
      builder: (stubKey) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(_side, 16, _side, 4),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
          ),
          const SizedBox(height: _PaperPainter.hole * 2),
          Padding(
            key: stubKey,
            padding: const EdgeInsets.fromLTRB(_side, 0, _side, 14),
            child: stub,
          ),
        ],
      ),
    );
  }

  static const _side = 18.0;
}

/// اسم المبلغ والمبلغ الكبير في كعب الوصل. إذا كبر الخط نزل المبلغ تحت اسمه ولا يُقص
class StubAmount extends StatelessWidget {
  const StubAmount(this.label, this.amount, {super.key, this.color});
  final String label;
  final String amount;
  final Color? color;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 12,
      children: [
        Text(label, style: Texts.body.copyWith(color: context.palette.muted)),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            amount,
            style: Texts.figure.copyWith(fontSize: 44, height: 1.25, color: color),
          ),
        ),
      ],
    ),
  );
}

class _TicketPaper extends StatefulWidget {
  const _TicketPaper({required this.color, required this.dots, required this.builder});
  final Color color;
  final Color dots;
  final Widget Function(GlobalKey stub) builder;

  @override
  State<_TicketPaper> createState() => _TicketPaperState();
}

class _TicketPaperState extends State<_TicketPaper> {
  final _stub = GlobalKey();

  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: _PaperPainter(color: widget.color, dots: widget.dots, stub: _stub),
    child: Material(
      type: MaterialType.transparency,
      textStyle: Texts.body.copyWith(color: context.palette.ink),
      child: Ground(child: widget.builder(_stub)),
    ),
  );
}

/// الثقبان مقصوصان من الورقة نفسها، فيُرى ما تحتها أياً كان لونه
class _PaperPainter extends CustomPainter {
  const _PaperPainter({required this.color, required this.dots, required this.stub});
  final Color color;
  final Color dots;

  /// مكان الثقبين فوق الكعب، ويُعرف ارتفاعه بعد أن يُقاس
  final GlobalKey stub;

  static const hole = 13.0;
  static const _corner = Radius.circular(22);
  static const _shade = Color(0x66000830);

  @override
  void paint(Canvas canvas, Size size) {
    final paper = RRect.fromRectAndRadius(Offset.zero & size, _corner);
    final line = size.height - stub.currentContext!.size!.height - hole;
    final cut = Path.combine(
      PathOperation.difference,
      Path()..addRRect(paper),
      Path()
        ..addOval(Rect.fromCircle(center: Offset(0, line), radius: hole))
        ..addOval(Rect.fromCircle(center: Offset(size.width, line), radius: hole)),
    );
    canvas
      ..drawRRect(
        paper.deflate(14).shift(const Offset(0, 24)),
        Paint()
          ..color = _shade
          ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 14),
      )
      ..drawPath(cut, Paint()..color = color);
    final dot = Paint()..color = dots.withValues(alpha: 0.65);
    for (var x = 22.0; x <= size.width - 22; x += 5) {
      canvas.drawCircle(Offset(x, line), 1.25, dot);
    }
  }

  @override
  bool shouldRepaint(_PaperPainter old) => color != old.color || dots != old.dots;
}
