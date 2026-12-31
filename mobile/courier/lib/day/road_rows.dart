import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'stop_rows.dart';
import 'work_day.dart';

/// حي في الدرب. المفتوح تظهر شحناته تحته بترتيب الوصول
class AreaRow extends StatelessWidget {
  const AreaRow(
    this.name, {
    super.key,
    required this.count,
    required this.isOpen,
    required this.onOpen,
  });
  final String name;
  final int count;
  final bool isOpen;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) {
    final style = Texts.body.copyWith(color: context.palette.muted, fontWeight: FontWeight.w600);
    return MergeSemantics(
      child: Semantics(
        button: true,
        expanded: isOpen,
        child: InkWell(
          onTap: onOpen,
          child: _OnRoad(
            mark: null,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 50),
              child: Row(
                spacing: 10,
                children: [
                  Expanded(child: Text(name, style: style)),
                  Text('بقيت $count', style: style),
                  Icon(
                    isOpen ? LucideIcons.chevronDown : LucideIcons.chevronLeft,
                    size: 20,
                    color: context.palette.muted,
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// زبون لم يصله بعد. الذي أمامه الآن معيّنه ذهبي كبير
class RoadRow extends StatelessWidget {
  const RoadRow(
    this.stop, {
    super.key,
    required this.isCurrent,
    required this.isBent,
    required this.maxVisits,
    required this.highValueFrom,
  });
  final WorkStop stop;
  final bool isCurrent;

  /// الدرب يتعرج: سطر إلى اليمين وسطر إلى اليسار
  final bool isBent;
  final int maxVisits;
  final int? highValueFrom;

  @override
  Widget build(BuildContext context) => _StopOnRoad(
    stop,
    note: stop.stop.address,
    isBent: isBent,
    mark: switch (stop) {
      _ when isCurrent => (26, Palette.gold, false),
      WorkStop(isChanged: true) => (15, Palette.gold, false),
      _ => (15, context.palette.brand, true),
    },
    more: StopPills(stop.stop, maxVisits: maxVisits, highValueFrom: highValueFrom),
  );
}

/// ما سُجلت نتيجته أو ينتظر يوماً آخر، ومعه ماذا سُجل
class VisitedRoad extends StatelessWidget {
  const VisitedRoad(this.stops, {super.key});
  final List<WorkStop> stops;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (final (index, stop) in stops.indexed)
        _StopOnRoad(
          stop,
          note: [?(stop.stop.returnReason?.label ?? stop.resultText), stop.area].join('، '),
          isBent: index.isOdd,
          mark: switch (stop.state) {
            StopState.visited => (15, context.palette.bad, false),
            StopState.returning => (15, context.palette.back, false),
            _ => (15, context.palette.controlLine, true),
          },
        ),
    ],
  );
}

/// ضلع المعيّن، ولونه، وهل هو مفرّغ
typedef _Mark = (double side, Color color, bool isHollow);

class _StopOnRoad extends StatelessWidget {
  const _StopOnRoad(
    this.stop, {
    required this.note,
    required this.isBent,
    required this.mark,
    this.more,
  });
  final WorkStop stop;
  final String note;
  final bool isBent;
  final _Mark mark;
  final Widget? more;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: () => context.go('/day/${stop.number}'),
    child: _OnRoad(
      mark: mark,
      isBent: isBent,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 76),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(
            spacing: 12,
            children: [
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(stop.name, style: Texts.strong.copyWith(height: 1.4)),
                    Text(
                      note,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: Texts.small.copyWith(color: context.palette.muted),
                    ),
                    ?more,
                  ],
                ),
              ),
              Text(moneyText(stop.amount), style: Texts.strong),
            ],
          ),
        ),
      ),
    ),
  );
}

/// قطعة الدرب بجانب السطر. تبدأ وتنتهي في وسطها، فيتصل بما فوقه وتحته بأي ارتفاع
class _OnRoad extends StatelessWidget {
  const _OnRoad({required this.mark, this.isBent = false, required this.child});
  final _Mark? mark;
  final bool isBent;
  final Widget child;

  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: _RoadPainter(
      mark: mark,
      bend: isBent ? 9 : -9,
      road: context.palette.tint,
      dots: context.palette.controlLine,
      ground: context.palette.sand,
    ),
    child: Padding(padding: const EdgeInsetsDirectional.only(start: 56), child: child),
  );
}

class _RoadPainter extends CustomPainter {
  const _RoadPainter({
    required this.mark,
    required this.bend,
    required this.road,
    required this.dots,
    required this.ground,
  });
  final _Mark? mark;
  final double bend;
  final Color road;
  final Color dots;
  final Color ground;

  @override
  void paint(Canvas canvas, Size size) {
    final middle = size.width - 28;
    final at = Offset(middle + (mark == null ? 0 : bend), size.height / 2);
    final quarter = size.height / 4;
    final path = Path()
      ..moveTo(middle, 0)
      ..cubicTo(middle, quarter, at.dx, quarter, at.dx, at.dy)
      ..cubicTo(at.dx, at.dy + quarter, middle, at.dy + quarter, middle, size.height);
    canvas.drawPath(
      path,
      Paint()
        ..color = road
        ..style = PaintingStyle.stroke
        ..strokeWidth = 12,
    );
    final dot = Paint()..color = dots;
    for (final line in path.computeMetrics()) {
      for (var along = 5.0; along < line.length; along += 10) {
        canvas.drawCircle(line.getTangentForOffset(along)!.position, 1, dot);
      }
    }
    if (mark case (final side, final color, final isHollow)) {
      Diamond.draw(canvas, at, side, Paint()..color = isHollow ? ground : color);
      if (isHollow) {
        Diamond.draw(
          canvas,
          at,
          side,
          Paint()
            ..color = color
            ..style = PaintingStyle.stroke
            ..strokeWidth = 3,
        );
      }
    }
  }

  @override
  bool shouldRepaint(_RoadPainter old) =>
      mark != old.mark || bend != old.bend || road != old.road || ground != old.ground;
}
