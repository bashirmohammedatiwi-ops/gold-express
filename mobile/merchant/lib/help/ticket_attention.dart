import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'ticket_row.dart';

/// الأعداد من كل ما يحق للعضو رؤيته، لا من معاينة الطلبات الحديثة.
typedef TicketAttention = ({int waiting, int solved, List<OwnTicketRow> items});
typedef AttentionScope = ({int member, bool money, bool owner, bool shipments});

final attentionProvider = FutureProvider.autoDispose.family<TicketAttention?, AttentionScope>((
  ref,
  scope,
) async {
  if (ref.watch(workplaceProvider) != scope.member) return null;
  try {
    final json = await ref.read(apiProvider).get('/merchant-app/tickets/attention');
    if (json case {
      'waiting': final int waiting,
      'solved': final int solved,
      'items': final List<dynamic> rows,
    }) {
      if (!ref.mounted || waiting < 0 || solved < 0) return null;
      ref.refreshWhileShown();
      final seen = <int>{};
      final items = <OwnTicketRow>[];
      for (final row in rows.whereType<Json>()) {
        if (items.length == 3) break;
        if (row['payoutId'] != null && !scope.money) continue;
        final ticket = OwnTicketRow.fromJson(row);
        if ((ticket.status == TicketStatus.waiting || ticket.status == TicketStatus.solved) &&
            seen.add(ticket.id)) {
          items.add(ticket);
        }
      }
      return (waiting: waiting, solved: solved, items: items);
    }
    return null;
  } on ApiFailure catch (error) {
    if (error.status == 401 || error.status == 403) rethrow;
    // قد يعمل التطبيق مع إصدار سابق من الخادم. تبقى قائمة الطلبات متاحة.
    return null;
  }
});

class AttentionCard extends StatelessWidget {
  const AttentionCard(this.attention, {super.key});
  final TicketAttention attention;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final oldest = attention.items.firstOrNull;
    final waiting = oldest?.status == TicketStatus.waiting;
    return AppCard(
      isRaised: true,
      padding: const EdgeInsets.all(14),
      spacing: 12,
      children: [
        Row(
          spacing: 10,
          children: [
            Expanded(child: _Total(attention.waiting, 'ننتظر ردك', pending: true)),
            Expanded(child: _Total(attention.solved, 'أجبنا عنه', pending: false)),
          ],
        ),
        if (oldest != null) ...[
          Text(
            waiting ? 'أقدم رسالة تنتظر ردك' : 'أقدم جواب للمراجعة',
            style: Texts.small.copyWith(color: palette.muted),
          ),
          Text(oldest.title, style: Texts.title),
          Text(
            [
              'رسالة ${oldest.id}',
              ?oldest.recipientName,
              if (oldest.number != null) 'طلب ${oldest.number}',
              formatMoment(oldest.openedAt),
            ].join(' · '),
            style: Texts.small.copyWith(color: palette.muted),
          ),
          AppButton(
            waiting ? 'ننتظر ردك · افتحها' : 'أجبنا عنها · اقرأ الجواب',
            icon: waiting ? LucideIcons.messageCircle : LucideIcons.circleCheck,
            kind: ButtonKind.gold,
            onPressed: () => context.push('/help/tickets/${oldest.id}'),
          ),
          for (final ticket in attention.items.skip(1)) TicketRow(ticket),
        ],
      ],
    );
  }
}

class _Total extends StatelessWidget {
  const _Total(this.count, this.label, {required this.pending});
  final int count;
  final String label;
  final bool pending;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final highlight = pending && count > 0;
    final color = highlight ? palette.goldText : palette.link;
    return MergeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: highlight ? palette.goldWash : palette.wash,
          borderRadius: Shape.control,
        ),
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 4,
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  formatNumber(count),
                  style: Texts.figure.copyWith(color: color, fontSize: 26),
                ),
              ),
              Text(label, style: Texts.small.copyWith(fontWeight: FontWeight.w700)),
            ],
          ),
        ),
      ),
    );
  }
}
