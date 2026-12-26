import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'work_day.dart';

String moneyText(int amount) => amount == 0 ? 'مدفوعة' : formatNumber(amount);

/// ما يجب أن يعرفه عن الشحنة قبل أن يصل
class StopPills extends StatelessWidget {
  const StopPills(this.stop, {super.key, required this.maxVisits});
  final CourierStop stop;
  final int maxVisits;

  /// فوقها يحتاج التسليم إثباتاً
  static const _highValue = 500000;

  @override
  Widget build(BuildContext context) {
    final pills = [
      if (stop.isFromBefore) Pill(stop.dayNumber == 2 ? 'من أمس' : 'يومها ${stop.dayNumber} معك'),
      if (stop.visit >= maxVisits) const Pill('الزيارة الأخيرة', tone: PillTone.bad),
      if (stop.value > _highValue) const Pill('قيمة عالية', tone: PillTone.moving),
    ];
    return pills.isEmpty
        ? const SizedBox.shrink()
        : Padding(
            padding: const EdgeInsets.only(top: 5),
            child: Wrap(spacing: 6, runSpacing: 6, children: pills),
          );
  }
}

/// حي في القائمة. المفتوح تظهر شحناته بترتيب الوصول
class AreaCard extends StatelessWidget {
  const AreaCard(
    this.name, {
    super.key,
    required this.stops,
    required this.isOpen,
    required this.onOpen,
    required this.maxVisits,
    required this.next,
  });
  final String name;
  final List<WorkStop> stops;
  final bool isOpen;
  final VoidCallback onOpen;
  final int maxVisits;

  /// التالي، علامته ذهبية
  final String? next;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return AppCard(
      padding: EdgeInsets.zero,
      spacing: 0,
      children: [
        Semantics(
          button: true,
          expanded: isOpen,
          child: InkWell(
            onTap: onOpen,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 14),
              child: Row(
                spacing: 12,
                children: [
                  Dot(isOpen ? Tone.warn : Tone.neutral),
                  Expanded(child: Text(name, style: Texts.strong)),
                  Text('${stops.length}', style: Texts.body.copyWith(color: palette.muted)),
                  Icon(isOpen ? LucideIcons.chevronDown : LucideIcons.chevronLeft, size: 22),
                ],
              ),
            ),
          ),
        ),
        if (isOpen) ...[
          ColoredBox(color: palette.line, child: const SizedBox(height: 1)),
          for (final (index, stop) in stops.indexed)
            _StopRow(stop, order: index + 1, isNext: stop.number == next, maxVisits: maxVisits),
        ],
      ],
    );
  }
}

class _StopRow extends StatelessWidget {
  const _StopRow(this.stop, {required this.order, required this.isNext, required this.maxVisits});
  final WorkStop stop;
  final int order;
  final bool isNext;
  final int maxVisits;

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: () => context.go('/day/${stop.number}'),
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 16,
        children: [
          _Order(order, isNext: isNext),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(stop.name, style: Texts.strong),
                Text(
                  stop.stop.address,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: Texts.small.copyWith(color: context.palette.muted),
                ),
                StopPills(stop.stop, maxVisits: maxVisits),
              ],
            ),
          ),
          Text(moneyText(stop.stop.codAmount), style: Texts.strong),
        ],
      ),
    ),
  );
}

/// ترتيبها في معيّن
class _Order extends StatelessWidget {
  const _Order(this.order, {required this.isNext});
  final int order;
  final bool isNext;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return SizedBox.square(
      dimension: 30,
      child: Stack(
        alignment: Alignment.center,
        children: [
          Transform.rotate(
            angle: pi / 4,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: isNext ? Palette.gold : palette.panel,
                border: Border.all(color: isNext ? Palette.gold : palette.link, width: 1.5),
                borderRadius: BorderRadius.circular(3),
              ),
              child: const SizedBox.square(dimension: 21),
            ),
          ),
          // العدد لا يكبر مع خط الهاتف، فمكانه محدود والترتيب يُقرأ من مكانه
          Text(
            '$order',
            textScaler: TextScaler.noScaling,
            style: Texts.small.copyWith(
              color: isNext ? Palette.onGold : palette.link,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

/// ما سُجلت نتيجته أو ينتظر يوماً آخر، ومعه ماذا سُجل
class VisitedRows extends StatelessWidget {
  const VisitedRows(this.stops, {super.key});
  final List<WorkStop> stops;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final stop in stops)
      LineRow(
        title: stop.name,
        detail: stop.stop.returnReason?.label ?? stop.resultText,
        note: stop.area,
        aside: Text(moneyText(stop.stop.codAmount), style: Texts.strong),
        onTap: () => context.go('/day/${stop.number}'),
      ),
  ]);
}
