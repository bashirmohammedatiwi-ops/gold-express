import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../amounts/amount_ask_card.dart';
import '../handovers/handover_data.dart';
import '../handovers/packing_card.dart';
import '../handovers/tasks.dart';
import '../handovers/work_screen.dart';
import '../help/compensation_row.dart';
import '../help/help_data.dart';
import '../link/keys_screen.dart';
import '../link/partner_cards.dart';
import '../link/link_data.dart';
import '../money/available_amount.dart';
import '../money/money_data.dart';
import '../money/old_balance_card.dart';
import '../money/old_balance_data.dart';
import '../money/open_request.dart';
import '../session/activation.dart';
import '../session/me.dart';
import '../shipments/late_shipment_card.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import '../team/work_text.dart';

const OrdersFilter _needs = (view: OwnView.needs, q: '');

/// رئيسية صاحب الحساب ومدير المتجر: ما ينتظر جوابه أولاً، ثم أين صارت شحناته
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  /// يكفي لأول نظرة، والباقي في القائمة
  static const _most = 3;

  void _open(BuildContext context, WidgetRef ref, OwnView view) {
    ref.read(ordersFilterProvider.notifier).view(view);
    context.go('/orders');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (now.isActivating) return const ActivationHome();
    final counts = ref.watch(countsProvider);
    final asks = now.can(MemberPower.amountApprove)
        ? ref.watch(amountAsksProvider).value ?? const <OwnAmountAsk>[]
        : const <OwnAmountAsk>[];
    final money = now.can(MemberPower.moneyUse) ? ref.watch(ownMoneyProvider).value : null;
    final old = now.can(MemberPower.accountOwn) ? ref.watch(oldBalanceProvider).value : null;
    final oldWaits = old != null && needsAnswer(old);
    // طلب مال خرج صاحبه من عمله، فينتظر صاحب الحساب
    final isPaused = now.can(MemberPower.accountOwn) && money?.open?.ownerBy != null;
    final paused = isPaused ? money!.open : null;
    final late = now.can(MemberPower.accountOwn)
        ? ref.watch(lateShipmentsProvider).value ?? const <LateShipment>[]
        : const <LateShipment>[];
    final links = now.can(MemberPower.accountOwn) ? ref.watch(keysProvider).value : null;
    final stoppedLinks = (links?.keys ?? const <MerchantKey>[]).where(isStoppedLink);
    final partnerAsks = links?.asks ?? const <PartnerAsk>[];
    final decisions = now.can(MemberPower.moneyUse)
        ? ref.watch(helpProvider).value?.decisions ?? const <OwnCompensation>[]
        : const <OwnCompensation>[];
    final work = ref.watch(handoverWorkProvider).value;
    final tasks = work == null ? const <HandoverTask>[] : tasksIn(work);
    final packing = work?.packing ?? const <OwnPackingCheck>[];
    return AppScreen(
      title: now.merchantName,
      subtitle: storesText(now.allStores, now.stores),
      actions: [HeaderAction(LucideIcons.circleUserRound, 'حسابي', () => context.go('/account'))],
      below: SearchBox.opens(
        hint: 'ابحث باسم الزبون أو هاتفه',
        onOpen: () {
          context.go('/orders');
          ref.read(ordersSearchFocusProvider).requestFocus();
        },
      ),
      hero: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 14,
        children: [
          if (money != null) _Available(money),
          const SectionTitle('تحتاجك', isOnHero: true),
        ],
      ),
      onRefresh: () async {
        ref
          ..invalidate(ordersProvider(_needs))
          ..invalidate(countsProvider)
          ..invalidate(amountAsksProvider)
          ..invalidate(ownMoneyProvider)
          ..invalidate(oldBalanceProvider)
          ..invalidate(helpProvider)
          ..invalidate(lateShipmentsProvider)
          ..invalidate(keysProvider)
          ..invalidate(handoverWorkProvider);
        await ref.read(countsProvider.future);
      },
      footer: [
        AppButton(
          'شحنة جديدة',
          icon: LucideIcons.plus,
          onPressed: now.isMerchantActive ? () => context.go('/new') : null,
        ),
      ],
      children: [
        if (!now.isMerchantActive)
          const Notice('حساب التاجر متوقف الآن، فلا تُقبل شحنات جديدة.', tone: Tone.bad),
        if (stoppedLinks.isNotEmpty)
          AppCard.rows([for (final key in stoppedLinks) KeyRow(key, key: ValueKey(key.id))]),
        // المندوب واقف ينتظر، ثم ما مهلته أيام
        for (final (index, ask) in asks.take(_most).indexed)
          AmountAskCard(ask, key: ValueKey(ask.id), isFirst: index == 0, opensShipment: true),
        for (final one in packing) PackingCard(one, key: ValueKey(('packing', one.id))),
        if (paused != null)
          OpenRequest(
            paused,
            branchName: money!.branchName,
            isFirst: asks.isEmpty && packing.isEmpty,
            key: ValueKey(paused.id),
          ),
        if (oldWaits) OldBalanceCard(old),
        for (final one in late.take(_most)) LateShipmentCard(one, key: ValueKey(('late', one.id))),
        for (final one in partnerAsks) PartnerAskCard(one, key: ValueKey(('partner', one.id))),
        for (final one in decisions.take(_most))
          DecisionCard(one, key: ValueKey(('decision', one.id))),
        if (tasks.isNotEmpty) TaskRows(tasks),
        Loaded(
          ref.watch(ordersProvider(_needs)),
          onRetry: () => ref.invalidate(ordersProvider(_needs)),
          builder: (page) {
            final shownAbove = {for (final ask in asks.take(_most)) ask.number};
            final others = page.items.where((one) => !shownAbove.contains(one.number)).toList();
            if (others.isEmpty) {
              return shownAbove.isEmpty &&
                      packing.isEmpty &&
                      tasks.isEmpty &&
                      decisions.isEmpty &&
                      late.isEmpty &&
                      partnerAsks.isEmpty &&
                      !oldWaits &&
                      paused == null
                  ? const AppCard(children: [Text('لا شيء ينتظرك الآن')])
                  : const SizedBox.shrink();
            }
            return AppCard.rows([
              for (final shipment in others.take(_most)) OrderRow(shipment),
              if (others.length > _most)
                LineRow(title: 'كل ما يحتاجك', onTap: () => _open(context, ref, OwnView.needs)),
            ]);
          },
        ),
        if (work != null) ...[ToCheckRows(work.toCheck), AwaitingRows(awaitingIn(work))],
        Loaded(
          counts,
          onRetry: () => ref.invalidate(countsProvider),
          builder: (counts) => Row(
            spacing: 10,
            children: [
              for (final (view, label, count) in [
                (OwnView.running, 'جارية', counts.running),
                (OwnView.delivered, 'سُلّمت اليوم', counts.deliveredToday),
                (OwnView.returning, 'راجعة', counts.returning),
              ])
                Expanded(child: CountCard(label, count, onTap: () => _open(context, ref, view))),
            ],
          ),
        ),
      ],
    );
  }
}

/// كم يسحب الآن. الطلب نفسه في «مالي»، وتُفتح من هنا
class _Available extends StatelessWidget {
  const _Available(this.money);
  final OwnMoney money;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: InkWell(
      borderRadius: context.shape.control,
      onTap: () => context.go('/money'),
      child: Row(
        children: [
          Expanded(child: AvailableAmount(money)),
          const Icon(LucideIcons.chevronLeft, size: 24, color: Palette.onHero),
        ],
      ),
    ),
  );
}
