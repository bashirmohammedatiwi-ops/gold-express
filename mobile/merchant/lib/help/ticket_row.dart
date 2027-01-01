import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

extension TicketTone on TicketStatus {
  /// ذهبي لما ينتظره هو، ومفرغ لما هو عندنا
  Tone get tone => switch (this) {
    TicketStatus.waiting || TicketStatus.solved => Tone.warn,
    TicketStatus.closed => Tone.good,
    TicketStatus.open || TicketStatus.inCase || TicketStatus.unknown => Tone.neutral,
  };
}

/// عمّ الطلب: شحنة باسم صاحبها، أو كشف
String? aboutText({required String? number, required String? recipientName, int? payoutId}) =>
    recipientName ?? number ?? (payoutId == null ? null : 'كشف $payoutId');

class TicketRow extends StatelessWidget {
  const TicketRow(this.ticket, {super.key});
  final OwnTicketRow ticket;

  @override
  Widget build(BuildContext context) => LineRow(
    title: inOrderWords(ticket.title),
    detail: aboutText(
      number: ticket.number,
      recipientName: ticket.recipientName,
      payoutId: ticket.payoutId,
    ),
    note: [
      'رسالة ${ticket.id}',
      if (ticket.number != null && ticket.recipientName != null) 'طلب ${ticket.number}',
      formatMoment(ticket.openedAt),
      ?ticket.byName,
    ].join(' · '),
    mark: Dot(ticket.status.tone),
    aside: Text(
      ticket.status.label,
      style: Texts.small.copyWith(color: context.palette.muted, fontWeight: FontWeight.w600),
    ),
    onTap: () => context.push('/help/tickets/${ticket.id}'),
  );
}
