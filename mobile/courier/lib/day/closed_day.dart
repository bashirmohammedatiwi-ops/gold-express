import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../merchants/errands.dart';
import 'day_header.dart';
import 'day_sync.dart';
import 'stop_rows.dart';
import 'work_day.dart';

/// بعد الإقفال: ما بقي معه حتى الغد
class ClosedDay extends ConsumerWidget {
  const ClosedDay(this.day, {super.key});
  final WorkDay day;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'أُقفل يومك',
    subtitle: 'سُلّمت ${day.delivered}',
    actions: [DayDownload(day.server.courierId)],
    onRefresh: ref.read(daySyncProvider.notifier).now,
    children: [
      if (day.server.cashClosing?.canAnswer ?? false)
        AppCard(
          tone: CardTone.waiting,
          padding: const EdgeInsets.symmetric(horizontal: 20),
          children: [
            LineRow(
              title: 'في نقدك فرق ينتظر جوابك',
              note: 'أجب قبل أن يُقفل بحضور المشرف',
              onTap: () => context.go('/closing'),
            ),
          ],
        ),
      AppCard(
        children: [
          Text(
            day.stops.isEmpty ? 'لم تبق معك شحنة. نراك غداً.' : 'معك ${day.stops.length} حتى الغد',
            style: Texts.strong,
          ),
        ],
      ),
      ErrandsCard(day.server.errands),
      if (day.stops.isNotEmpty) VisitedRows(day.stops),
    ],
  );
}
