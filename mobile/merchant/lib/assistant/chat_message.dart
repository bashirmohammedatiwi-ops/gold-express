import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/order_row.dart';
import 'change_card.dart';

/// كلام التاجر في جهة، وكلام المساعد باسمه في الأخرى، وتحته ما وجده في النظام
class ChatMessage extends StatelessWidget {
  const ChatMessage(this.message, {super.key, required this.onDone, this.mainCard});
  final AssistantMessage message;
  final VoidCallback onDone;

  /// البطاقة التي لها الزر الذهبي
  final String? mainCard;

  @override
  Widget build(BuildContext context) {
    final AssistantMessage(:isMine, :text, :facts, :changes) = message;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        _Said(text, isMine: isMine),
        for (final fact in facts)
          if (_rowsOf(context, fact) case final rows when rows.isNotEmpty) AppCard.rows(rows),
        for (final change in changes)
          ChangeCard(
            change,
            key: ValueKey(change.id),
            isMain: change.id == mainCard,
            onDone: onDone,
          ),
      ],
    );
  }

  static List<Widget> _rowsOf(BuildContext context, AssistantFact fact) => [
    if (fact.shipment case final parcel?)
      LineRow(
        label: [parcel.number, ?parcel.areaName].join('، '),
        title: parcel.recipientName ?? 'الشحنة',
        note: switch (parcel.postponedTo) {
          final day? => 'موعدها ${formatDay(day)}',
          null => null,
        },
        aside: Pill(parcel.title, tone: parcel.tone.pill),
        onTap: () => context.push('/orders/${parcel.number}'),
      ),
    if (fact.opens case final door?)
      LineRow(title: 'افتح: ${door.screen.label}', onTap: () => _open(context, door)),
    if (fact.ticketId case final id?)
      LineRow(
        title: 'طلبك عند موظف',
        note: 'يرد عليك فيه',
        onTap: () => context.push('/help/tickets/$id'),
      ),
  ];

  static void _open(BuildContext context, AssistantDoor door) {
    final AssistantDoor(:screen, :number) = door;
    if (screen == AssistantScreen.money) return context.go('/money');
    if (number == null) return context.go('/orders');
    context.push(switch (screen) {
      AssistantScreen.edit => '/orders/$number/edit',
      AssistantScreen.problem => '/orders/$number/problem',
      _ => '/orders/$number',
    });
  }
}

class _Said extends StatelessWidget {
  const _Said(this.text, {required this.isMine});
  final String text;
  final bool isMine;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Align(
      alignment: isMine ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
      child: FractionallySizedBox(
        widthFactor: 0.88,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: isMine ? palette.tint : palette.wash,
            borderRadius: context.shape.control,
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 2,
              children: [
                Text(isMine ? 'أنت' : 'المساعد', style: Texts.small.copyWith(color: palette.muted)),
                Text(text),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
