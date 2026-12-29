import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import '../handovers/work_screen.dart';
import '../money/hero_amount.dart';
import '../money/money_data.dart';
import '../money/withdrawal.dart';
import '../notices/notice_bell.dart';
import '../session/activation.dart';
import '../session/me.dart';
import '../shipments/orders_screen.dart';
import '../shipments/shipment_data.dart';
import '../team/work_text.dart';
import 'needs.dart';
import 'where_now.dart';

/// رئيسية صاحب الحساب ومدير المتجر: ماله، ثم أول ما ينتظر جوابه، ثم أين صارت شحناته
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (now.isActivating) return const ActivationHome();
    final money = now.can(MemberPower.moneyUse) ? ref.watch(ownMoneyProvider).value : null;
    final work = ref.watch(handoverWorkProvider).value;
    final (all: needs, :missing) = needsOf(ref);
    final orders = ref.watch(ordersProvider(neededOrders));
    return AppScreen(
      title: now.merchantName,
      subtitle: storesText(now.allStores, now.stores),
      actions: [
        const NoticeBell(),
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        HeaderAction(
          LucideIcons.search,
          'ابحث باسم الزبون أو هاتفه',
          () => context.push(searchPath),
        ),
        HeaderAction(LucideIcons.circleUserRound, 'حسابي', () => context.go('/account')),
      ],
      below: money == null
          ? null
          // ذهبي واحد في الشاشة: لمن ينتظره المندوب قبل السحب
          : _Withdraw(money, isGold: needs.firstOrNull?.isUrgent != true),
      onRefresh: () async {
        refreshNeeds(ref);
        ref.invalidate(countsProvider);
        await ref.read(countsProvider.future);
      },
      children: [
        if (!now.isMerchantActive)
          const Notice('حساب التاجر متوقف الآن، فلا تُقبل شحنات جديدة.', tone: Tone.bad),
        if (needs.isNotEmpty)
          ..._first(context, needs, hasMore: orders.value?.nextCursor != null)
        else if (missing == null)
          const Notice('لا شيء ينتظرك الآن', tone: Tone.good),
        // ما وصل يظهر، وما تعذر يُقال معه
        if (missing != null && (needs.isEmpty || missing.hasError)) MissingNeeds(missing),
        const SectionTitle('أين شحناتك الآن'),
        const WhereNow(),
        if (work != null) ...[ToCheckRows(work.toCheck), AwaitingRows(awaitingIn(work))],
        if (needs.isEmpty) const NewestRunning(),
      ],
    );
  }

  /// واحدة كاملة، وما بعدها سطر خلفها
  List<Widget> _first(BuildContext context, List<Need> needs, {required bool hasMore}) {
    void openAll() => context.go('/home/needs');
    final next = needs.elementAtOrNull(1);
    return [
      TitleWithAll(
        'تحتاجك',
        count: '${needs.length}${hasMore ? '+' : ''}',
        onAll: next == null ? null : openAll,
      ),
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          needs.first.card(isFirst: true),
          if (next != null) _Behind('وبعده: ${next.brief}', onTap: openAll),
        ],
      ),
    ];
  }
}

/// كم يسحب الآن، والسحب من مكانه
class _Withdraw extends ConsumerWidget {
  const _Withdraw(this.money, {required this.isGold});
  final OwnMoney money;
  final bool isGold;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Row(
    spacing: 12,
    crossAxisAlignment: CrossAxisAlignment.end,
    children: [
      Expanded(
        child: MergeSemantics(
          child: InkWell(
            borderRadius: Shape.control,
            onTap: () => context.go('/money'),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: HeroAmount(money.available, label: availableLabel(money)),
            ),
          ),
        ),
      ),
      if (withdrawalOf(money, ref.watch(nowProvider)) == Withdrawal.open)
        Ground(
          isBlue: true,
          child: AppButton(
            'اسحب',
            kind: isGold ? ButtonKind.gold : ButtonKind.plain,
            isSmall: true,
            onPressed: () => context.push(withdrawPath),
          ),
        ),
    ],
  );
}

/// حافة التي بعدها، تظهر من خلف الأولى
class _Behind extends StatelessWidget {
  const _Behind(this.text, {required this.onTap});
  final String text;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 14),
      child: MergeSemantics(
        child: Semantics(
          button: true,
          child: Material(
            color: palette.tint,
            borderRadius: const BorderRadius.vertical(bottom: Radius.circular(16)),
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: onTap,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
                child: Row(
                  spacing: 10,
                  children: [
                    Expanded(
                      child: Text(
                        text,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Texts.body.copyWith(color: palette.link),
                      ),
                    ),
                    Icon(LucideIcons.chevronLeft, size: 21, color: palette.link),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
