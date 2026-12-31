import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show ProviderListenable;
import 'package:go_router/go_router.dart';

import '../amounts/amount_ask_card.dart';
import '../handovers/handover_data.dart';
import '../handovers/packing_card.dart';
import '../help/compensation_row.dart';
import '../help/help_data.dart';
import '../link/keys_screen.dart';
import '../link/link_data.dart';
import '../link/partner_cards.dart';
import '../money/money_data.dart';
import '../money/old_balance_card.dart';
import '../money/old_balance_data.dart';
import '../money/open_request.dart';
import '../money/wallet_privacy.dart';
import '../session/me.dart';
import '../shipments/late_shipment_card.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';

const OrdersFilter neededOrders = (view: OwnView.needs, q: '', slice: null);

/// أمر واحد ينتظر جوابه: سطر يقوله وهو خلف غيره، وبطاقته كاملة
class Need {
  const Need(this.brief, this.card, {this.isUrgent = false});
  final String brief;

  /// الأول وحده له الزر الذهبي
  final Widget Function({required bool isFirst}) card;

  /// مندوب واقف ينتظر جوابه، فقبل غيره
  final bool isUrgent;
}

/// كل ما ينتظره، والمندوب الواقف قبل غيره. missing أول ما لم يصل بعد أو تعذر جلبه،
/// فلا يُقال له «لا شيء ينتظرك» ونحن لا نعرف
typedef Needs = ({List<Need> all, AsyncValue<Object?>? missing});

/// ما لا صلاحية له فيه لا يُسأل السيرفر عنه
Needs needsOf(WidgetRef ref) {
  final now = ref.watch(nowProvider);
  final isOwner = now.can(MemberPower.accountOwn);
  AsyncValue<Object?>? missing;
  T? read<T>(ProviderListenable<AsyncValue<T>> source, {bool isHis = true}) {
    if (!isHis) return null;
    final value = ref.watch(source);
    if (!value.hasValue && missing?.hasError != true) missing = value;
    return value.value;
  }

  final usesMoney = now.can(MemberPower.moneyUse);
  final asks = read(amountAsksProvider, isHis: now.can(MemberPower.amountApprove)) ?? const [];
  final links = read(keysProvider, isHis: isOwner);
  final money = read(ownMoneyProvider, isHis: usesMoney);
  final old = read(oldBalanceProvider, isHis: isOwner);
  final late = read(lateShipmentsProvider, isHis: isOwner) ?? const [];
  final help = read(helpProvider, isHis: usesMoney);
  final work = read(handoverWorkProvider);
  final orders = read(ordersProvider(neededOrders));
  final asked = {for (final ask in asks) ask.number};
  final hidden = ref.watch(walletHiddenProvider);
  // لا يتسرب مبلغ من سطر «وبعده» أو من شاشة «تحتاجك»، ولا نُسقط مهمة عاجلة.
  Need privateNeed(String label, Need task) => hidden
      ? Need(
          label,
          isUrgent: task.isUrgent,
          ({required isFirst}) => AppCard(
            children: [
              Text(label, style: Texts.strong),
              AppButton(
                'أظهر المبالغ للمراجعة',
                icon: LucideIcons.eye,
                kind: ButtonKind.plain,
                onPressed: () => ref.read(walletHiddenProvider.notifier).toggle(),
              ),
            ],
          ),
        )
      : task;

  final all = [
    for (final ask in asks) privateNeed('المندوب ينتظر قرارك بشأن المبلغ', _amount(ask)),
    for (final one in work?.packing ?? const <OwnPackingCheck>[]) _packing(one),
    for (final key in links?.keys ?? const <MerchantKey>[])
      if (isStoppedLink(key)) _stoppedLink(key),
    // طلب مال خرج صاحبه من عمله، فينتظر صاحب الحساب
    if (money?.open case final open? when isOwner && open.ownerBy != null)
      privateNeed('طلب سحب متوقف ينتظر قرارك', _stoppedPayout(open, money!)),
    if (old != null && needsAnswer(old))
      privateNeed(
        'رصيدك من النظام القديم',
        Need('رصيدك من النظام القديم', ({required isFirst}) => OldBalanceCard(old)),
      ),
    for (final one in late) privateNeed('شحنة وصلت متأخرة', _late(one)),
    for (final one in links?.asks ?? const <PartnerAsk>[]) _partner(one),
    for (final one in help?.decisions ?? const <OwnCompensation>[])
      privateNeed('تعويض ينتظر قرارك', _decision(one)),
    for (final one in work?.confirms ?? const <OwnHandoverRow>[])
      if (one.kind != HandoverKind.pickup) _return(one),
    for (final one in orders?.items ?? const <OwnShipmentRow>[])
      if (!asked.contains(one.number)) _shipment(one),
  ];
  return (all: all, missing: missing);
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

Need _stoppedPayout(OwnPayout open, OwnMoney money) => Need(
  'أوقفنا طلب ${formatNumber(open.amount)}',
  ({required isFirst}) => OpenRequest(open, money: money, key: ValueKey(open.id)),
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

/// المندوب الذي يعدّ وما عنده من طلبات لهما بطاقة الرئيسية الأولى، فالباقي الرواجع
Need _return(OwnHandoverRow one) => Need(
  'رواجع تستلمها: ${formatNumber(one.count)}',
  ({required isFirst}) => Builder(
    builder: (context) => AppCard.rows([
      LineRow(
        title: 'رواجع تستلمها: ${formatNumber(one.count)}',
        note: [
          one.courierName == null ? 'تستلمها من الفرع' : 'مع المندوب ${one.courierName}',
          ?one.storeName,
        ].join('، '),
        mark: const DiamondIcon.back(LucideIcons.packageOpen),
        onTap: () => context.push('/handovers/${one.id}'),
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

/// مكان ما ينتظره قبل أن نعرفه، أو إذا تعذر جلب بعضه
class MissingNeeds extends ConsumerWidget {
  const MissingNeeds(this.missing, {super.key});
  final AsyncValue<Object?> missing;

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      Loaded(missing, onRetry: () => refreshNeeds(ref), builder: (_) => const SizedBox.shrink());
}

void refreshNeeds(WidgetRef ref) => ref
  ..invalidate(ordersProvider(neededOrders))
  ..invalidate(amountAsksProvider)
  ..invalidate(ownMoneyProvider)
  ..invalidate(oldBalanceProvider)
  ..invalidate(helpProvider)
  ..invalidate(lateShipmentsProvider)
  ..invalidate(keysProvider)
  ..invalidate(handoverWorkProvider);
