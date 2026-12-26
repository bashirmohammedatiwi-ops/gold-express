import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

extension TicketTone on TicketStatus {
  PillTone get pill => switch (this) {
    TicketStatus.waiting => PillTone.waiting,
    TicketStatus.solved => PillTone.good,
    TicketStatus.open || TicketStatus.inCase => PillTone.moving,
    TicketStatus.closed || TicketStatus.unknown => PillTone.plain,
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
    title: ticket.title,
    detail: aboutText(
      number: ticket.number,
      recipientName: ticket.recipientName,
      payoutId: ticket.payoutId,
    ),
    note: [formatMoment(ticket.openedAt), ?ticket.byName].join('، '),
    aside: Pill(ticket.status.label, tone: ticket.status.pill),
    onTap: () => context.push('/help/tickets/${ticket.id}'),
  );
}
