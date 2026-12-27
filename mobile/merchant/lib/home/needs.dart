import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../amounts/amount_ask_card.dart';
import '../handovers/handover_data.dart';
import '../handovers/packing_card.dart';
import '../handovers/tasks.dart';
import '../help/compensation_row.dart';
import '../help/help_data.dart';
import '../link/keys_screen.dart';
import '../link/link_data.dart';
import '../link/partner_cards.dart';
import '../money/money_data.dart';
import '../money/old_balance_card.dart';
import '../money/old_balance_data.dart';
import '../money/open_request.dart';
import '../session/me.dart';
import '../shipments/late_shipment_card.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';

const OrdersFilter neededOrders = (view: OwnView.needs, q: '');

/// أمر واحد ينتظر جوابه: سطر يقوله وهو خلف غيره، وبطاقته كاملة
class Need {
  const Need(this.brief, this.card, {this.isUrgent = false});
  final String brief;

  /// الأول وحده له الزر الذهبي
  final Widget Function({required bool isFirst}) card;

  /// مندوب واقف ينتظر جوابه، فله الذهبي قبل السحب
  final bool isUrgent;
}

/// كل ما ينتظره، من الأعجل إلى ما مهلته أيام. وما لا صلاحية له فيه لا يُسأل السيرفر عنه
List<Need> needsOf(WidgetRef ref) {
  final now = ref.watch(nowProvider);
  final isOwner = now.can(MemberPower.accountOwn);
  final links = isOwner ? ref.watch(keysProvider).value : null;
  final asks = now.can(MemberPower.amountApprove)
      ? ref.watch(amountAsksProvider).value ?? const <OwnAmountAsk>[]
      : const <OwnAmountAsk>[];
  final money = now.can(MemberPower.moneyUse) ? ref.watch(ownMoneyProvider).value : null;
  final old = isOwner ? ref.watch(oldBalanceProvider).value : null;
  final late = isOwner ? ref.watch(lateShipmentsProvider).value : null;
  final help = now.can(MemberPower.moneyUse) ? ref.watch(helpProvider).value : null;
  final work = ref.watch(handoverWorkProvider).value;
  final orders = ref.watch(ordersProvider(neededOrders)).value;
  final asked = {for (final ask in asks) ask.number};
  return [
    for (final key in links?.keys ?? const <MerchantKey>[])
      if (isStoppedLink(key)) _stoppedLink(key),
    for (final ask in asks) _amount(ask),
    for (final one in work?.packing ?? const <OwnPackingCheck>[]) _packing(one),
    // طلب مال خرج صاحبه من عمله، فينتظر صاحب الحساب
    if (money?.open case final open? when isOwner && open.ownerBy != null)
      Need(
        'أوقفنا طلب ${formatNumber(open.amount)}',
        ({required isFirst}) => OpenRequest(
          open,
          branchName: money!.branchName,
          isFirst: isFirst,
          key: ValueKey(open.id),
        ),
      ),
    if (old != null && needsAnswer(old))
      Need('رصيدك من النظام القديم', ({required isFirst}) => OldBalanceCard(old)),
    for (final one in late ?? const <LateShipment>[]) _late(one),
    for (final one in links?.asks ?? const <PartnerAsk>[]) _partner(one),
    for (final one in help?.decisions ?? const <OwnCompensation>[]) _decision(one),
    if (work != null)
      for (final task in tasksIn(work)) _task(task),
    for (final one in orders?.items ?? const <OwnShipmentRow>[])
      if (!asked.contains(one.number)) _shipment(one),
  ];
}

Need _stoppedLink(MerchantKey key) => Need(
  '${key.name}: ${stateOfKey(key).$2}',
  ({required isFirst}) => AppCard.rows([KeyRow(key)], key: ValueKey(('key', key.id))),
);

Need _amount(OwnAmountAsk ask) => Need(
  '${ask.recipientName ?? ask.number} يدفع ${formatNumber(ask.after)} بدل ${formatNumber(ask.before)}',
  ({required isFirst}) =>
      AmountAskCard(ask, key: ValueKey(ask.id), isFirst: isFirst, opensShipment: true),
  isUrgent: true,
);

Need _packing(OwnPackingCheck one) => Need(
  'تغليف ضعيف لشحنة ${one.recipientName ?? one.number}',
  ({required isFirst}) => PackingCard(one, key: ValueKey(('packing', one.id))),
);

Need _late(LateShipment one) => Need(
  'شحنة ${one.recipientName} وصلت متأخرة',
  ({required isFirst}) => LateShipmentCard(one, key: ValueKey(('late', one.id))),
);

Need _partner(PartnerAsk one) => Need(
  '${one.partnerName} يطلب أن يعمل باسمك',
  ({required isFirst}) => PartnerAskCard(one, key: ValueKey(('partner', one.id))),
);

Need _decision(OwnCompensation one) => Need(
  decisionTitle(one),
  ({required isFirst}) => DecisionCard(one, key: ValueKey(('decision', one.id))),
);

Need _task(HandoverTask task) => Need(
  task.title,
  ({required isFirst}) => Builder(
    builder: (context) => AppCard.rows([
      LineRow(
        title: task.title,
        note: task.detail,
        mark: DiamondIcon(task.icon, tone: Tone.warn),
        onTap: () => context.push(task.path),
      ),
    ]),
  ),
);

Need _shipment(OwnShipmentRow one) => Need(
  '${one.recipientName ?? one.number}، ${one.title}',
  ({required isFirst}) => AppCard.rows([OrderRow(one)], key: ValueKey(one.number)),
);

/// «3 أمور»
String needsText(int count) => switch (count) {
  1 => 'أمر واحد',
  2 => 'أمران',
  _ when count % 100 >= 3 && count % 100 <= 10 => '$count أمور',
  _ when count % 100 < 3 => '$count أمر',
  _ => '$count أمراً',
};

void refreshNeeds(WidgetRef ref) => ref
  ..invalidate(ordersProvider(neededOrders))
  ..invalidate(amountAsksProvider)
  ..invalidate(ownMoneyProvider)
  ..invalidate(oldBalanceProvider)
  ..invalidate(helpProvider)
  ..invalidate(lateShipmentsProvider)
  ..invalidate(keysProvider)
  ..invalidate(handoverWorkProvider);
