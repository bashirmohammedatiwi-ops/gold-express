import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../help/writing.dart';
import '../session/me.dart';
import 'money_data.dart';

/// أسطر المال شحنة شحنة، في كشف أو في خانة من الرصيد
class DueRows extends ConsumerWidget {
  const DueRows(this.filter, {super.key});
  final DueFilter filter;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dues = duesProvider(filter);
    return PagedRows(
      ref.watch(dues),
      emptyText: 'لا شحنات هنا الآن',
      onRetry: () => ref.invalidate(dues),
      onMore: () => ref.read(dues.notifier).more(),
      row: _DueRow.new,
    );
  }
}

class _DueRow extends ConsumerWidget {
  const _DueRow(this.due);
  final OwnDue due;

  @override
  Widget build(BuildContext context, WidgetRef ref) => LineRow(
    title: due.recipientName ?? due.number,
    detail: due.kind == DueKind.delivery ? null : due.kind.label,
    note: '${due.number}، ${formatMoment(due.at)}',
    aside: Text(
      formatNumber(due.amount),
      textDirection: TextDirection.ltr,
      style: Texts.strong.copyWith(color: due.amount < 0 ? context.palette.bad : null),
    ),
    // المحاسب لا يفتح ملف الشحنة، ففيه هاتف الزبون وعنوانه. فيسأل عن السطر من هنا
    onTap: () => ref.read(nowProvider).can(MemberPower.shipmentsRead)
        ? context.push('/orders/${due.number}')
        : askAboutMoney(
            context,
            OwnProblem.wrongLine,
            title: '${OwnProblem.wrongLine.label}، ${due.recipientName ?? due.number}',
            number: due.number,
          ),
  );
}
