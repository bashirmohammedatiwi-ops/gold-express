import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../account/cash_split.dart';
import '../merchants/errands.dart';
import '../notices/notice_bell.dart';
import '../store/kept_lists.dart';
import 'day_header.dart';
import 'day_sync.dart';
import 'stop_rows.dart';
import 'work_day.dart';

/// بعد إنهاء اليوم: ما بقي معه حتى الغد
class ClosedDay extends ConsumerWidget {
  const ClosedDay(this.day, {super.key});
  final WorkDay day;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: _owesCash ? 'بقي تسليم النقد' : 'انتهى يومك',
    subtitle: 'سُلّمت ${day.delivered}',
    actions: [const NoticeBell(), DayDownload(day.server.courierId)],
    onRefresh: ref.read(daySyncProvider.notifier).now,
    children: [
      ?_cash(context, CashSplit(day.server, ref.watch(teamProvider).value)),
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

  bool get _owesCash => day.server.cashClosing == null && day.server.cash != 0;

  /// يومه في التوصيل انتهى، ونقده لم ينتهِ بعد
  Widget? _cash(BuildContext context, CashSplit split) {
    final CourierDay(:cashClosing, :commission) = day.server;
    final (title, note) = switch (cashClosing) {
      null when _owesCash => (
        'سلّم نقدك ${split.toWhom}',
        [
          commission > 0
              ? '${formatNumber(split.amount)} بعد أن تأخذ عمولتك'
              : formatNumber(split.amount),
          if (split.rest > 0) 'و${formatNumber(split.rest)} ${split.toMain}',
        ].join('، '),
      ),
      OwnCashClosing(canAnswer: true) => (
        'في نقدك فرق ينتظر جوابك',
        'أجب قبل أن يُعتمد العدّ بحضور المشرف',
      ),
      _ => (null, null),
    };
    if (title == null) return null;
    return AppCard(
      tone: CardTone.waiting,
      padding: const EdgeInsets.symmetric(horizontal: 20),
      children: [LineRow(title: title, note: note, onTap: () => context.go('/day/closing'))],
    );
  }
}
