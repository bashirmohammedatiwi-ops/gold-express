import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'work_day.dart';

String moneyText(int amount) => amount == 0 ? 'مدفوعة' : formatNumber(amount);

/// ما يجب أن يعرفه عن الشحنة قبل أن يصل
class StopPills extends StatelessWidget {
  const StopPills(this.stop, {super.key, required this.maxVisits, required this.highValueFrom});
  final CourierStop stop;
  final int maxVisits;

  /// فوقها يحتاج التسليم إثباتاً. null في قائمة حُفظت قبل أن يرسله السيرفر
  final int? highValueFrom;

  @override
  Widget build(BuildContext context) {
    final pills = [
      if (stop.isFromBefore) Pill(stop.dayNumber == 2 ? 'من أمس' : 'يومها ${stop.dayNumber} معك'),
      if (stop.visit >= maxVisits) const Pill('الزيارة الأخيرة', tone: PillTone.bad),
      if (highValueFrom case final from? when stop.value > from)
        const Pill('قيمة عالية', tone: PillTone.moving),
    ];
    return pills.isEmpty
        ? const SizedBox.shrink()
        : Padding(
            padding: const EdgeInsets.only(top: 5),
            child: Wrap(spacing: 6, runSpacing: 6, children: pills),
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
        aside: Text(moneyText(stop.amount), style: Texts.strong),
        onTap: () => context.go('/day/${stop.number}'),
      ),
  ]);
}
