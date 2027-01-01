import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../help/talk.dart';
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
    final AssistantMessage(:isMine, :text, :at, :facts, :changes) = message;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Bubble(text, by: '${isMine ? 'أنت' : 'المساعد'}، ${formatMoment(at)}', isMine: isMine),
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
        title: parcel.recipientName ?? 'الطلب',
        note: switch (parcel.postponedTo) {
          final day? => 'موعده ${formatDay(day)}',
          null => null,
        },
        aside: Pill(inOrderWords(parcel.title), tone: parcel.tone.pill),
        onTap: () => context.push('/orders/${parcel.number}'),
      ),
    if (fact.opens case final door?)
      LineRow(title: 'افتح: ${door.screen.label}', onTap: () => _open(context, door)),
    if (fact.ticketId case final id?)
      LineRow(
        title: 'رسالتك عند موظف',
        mark: const DiamondIcon(LucideIcons.headset),
        note: 'يرد عليك فيها',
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
