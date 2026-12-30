import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../business/tools.dart';
import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import '../handovers/work_screen.dart';
import '../help/help_data.dart';
import '../money/money_data.dart';
import '../money/wallet_privacy.dart';
import '../money/withdrawal.dart';
import '../notices/notice_bell.dart';
import '../session/activation.dart';
import '../session/me.dart';
import '../shipments/orders_screen.dart';
import '../shipments/shipment_data.dart';
import '../team/work_text.dart';
import 'needs.dart';
import 'parcel_route.dart';
import 'where_now.dart';

/// رئيسية صاحب الحساب ومدير المتجر. يُقدَّم المندوب الذي ينتظر جواباً على بقية المهام.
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
      scrollBelow: true,
      heading: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Image.asset(
          'images/wordmark-white.png',
          package: 'dahab_kit',
          width: 146,
          excludeFromSemantics: true,
        ),
      ),
      actions: [
        if (now.usesHelp) HeaderAction(LucideIcons.headset, 'المساعدة', () => context.go('/help')),
        HeaderAction(
          LucideIcons.search,
          'ابحث باسم الزبون أو هاتفه',
          () => context.push(searchPath),
        ),
        const NoticeBell(),
      ],
      below: _Overview(now),
      onRefresh: () async {
        refreshNeeds(ref);
        ref.invalidate(countsProvider);
        await ref.read(countsProvider.future);
      },
      children: [
        if (!now.isMerchantActive)
          const Notice('حساب التاجر متوقف الآن، فلا تُقبل شحنات جديدة.', tone: Tone.bad),
        if (money != null)
          _Wallet(
            money,
            key: ValueKey(now.memberId),
            canWithdraw:
                withdrawalOf(money, now) == Withdrawal.open && money.destination.heldUntil == null,
          ),
        // لا تتحرك الاختصارات تحت إصبع التاجر عند وصول طلب موافقة أو انتهاء مهلته.
        const QuickTools(),
        if (needs.firstOrNull?.isUrgent == true)
          ..._first(context, needs, hasMore: orders.value?.nextCursor != null),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          children: [
            const SectionTitle('أين شحناتك الآن'),
            TextButton.icon(
              icon: const Icon(LucideIcons.layoutGrid, size: 19),
              style: TextButton.styleFrom(
                foregroundColor: context.palette.link,
                padding: const EdgeInsets.symmetric(horizontal: 6),
              ),
              label: const Text('المزيد', style: Texts.body),
              onPressed: () => openTools(context, ref, customize: true),
            ),
          ],
        ),
        const WhereNow(),
        if (needs.isNotEmpty && !needs.first.isUrgent)
          ..._first(context, needs, hasMore: orders.value?.nextCursor != null)
        else if (missing == null && needs.isEmpty)
          const Notice('لا شيء ينتظرك الآن', tone: Tone.good),
        // ما وصل يظهر، وما تعذر يُقال معه
        if (missing != null && (needs.isEmpty || missing.hasError)) MissingNeeds(missing),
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

/// المجموع يعرض القسم نفسه الذي يفتحه، حتى إن تغيّر مرشّح الشاشة سابقاً.
class _Overview extends ConsumerWidget {
  const _Overview(this.now);
  final MemberNow now;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final running = ref.watch(countsProvider.select((value) => value.value?.running));
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            spacing: 7,
            children: [
              const Icon(LucideIcons.store, size: 17, color: Palette.gold),
              Expanded(
                child: Text(
                  '${now.merchantName}  ·  ${storesText(now.allStores, now.stores)}',
                  style: Texts.small.copyWith(
                    color: Palette.onHeroMuted,
                    fontWeight: FontWeight.w600,
                  ),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              if (now.can(MemberPower.moneyUse))
                TextButton.icon(
                  onPressed: () => context.go('/orders'),
                  style: TextButton.styleFrom(
                    foregroundColor: Palette.onHero,
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  icon: const Icon(LucideIcons.package, size: 18),
                  label: const Text('شحناتي', style: Texts.body),
                ),
            ],
          ),
          const SizedBox(height: 2),
          MergeSemantics(
            child: Semantics(
              button: true,
              child: InkWell(
                borderRadius: Shape.control,
                onTap: () => openOrders(context, ref, OwnView.running),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'الشحنات الجارية',
                            style: Texts.body.copyWith(color: Palette.onHero),
                          ),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Row(
                              spacing: 12,
                              children: [
                                Text(
                                  running == null ? '—' : formatNumber(running),
                                  style: Texts.figure.copyWith(color: Palette.onHero, fontSize: 42),
                                ),
                                const Icon(LucideIcons.chevronLeft, color: Palette.gold, size: 23),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (!large) const Flexible(child: ParcelRoute()),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Wallet extends ConsumerWidget {
  const _Wallet(this.money, {super.key, required this.canWithdraw});
  final OwnMoney money;
  final bool canWithdraw;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = context.palette;
    final hidden = ref.watch(walletHiddenProvider);
    final balance = Semantics(
      button: true,
      child: InkWell(
        borderRadius: Shape.control,
        onTap: () => context.go('/money'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              !canWithdraw && money.open == null && money.payeeName == null
                  ? 'الرصيد المتاح في الحساب'
                  : availableLabel(money),
              style: Texts.small.copyWith(color: palette.muted),
            ),
            const SizedBox(height: 4),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                hidden ? '••••••' : '${formatNumber(money.available)} د.ع',
                semanticsLabel: hidden ? 'الرصيد مخفي' : null,
                style: Texts.title.copyWith(color: palette.ink, fontSize: 22),
              ),
            ),
          ],
        ),
      ),
    );
    final action = AppButton(
      'اسحب',
      isSmall: true,
      kind: ButtonKind.plain,
      onPressed: () => context.push(withdrawPath),
    );
    final wideText = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    return Material(
      color: palette.panel,
      shape: RoundedRectangleBorder(
        borderRadius: Shape.card,
        side: BorderSide(color: palette.line),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            Row(
              spacing: 6,
              children: [
                Expanded(child: balance),
                IconButton(
                  tooltip: hidden ? 'أظهر الرصيد' : 'أخفِ الرصيد',
                  onPressed: () => ref.read(walletHiddenProvider.notifier).toggle(),
                  icon: Icon(
                    hidden ? LucideIcons.eye : LucideIcons.eyeOff,
                    color: palette.muted,
                    size: 21,
                  ),
                ),
                if (canWithdraw && !hidden && !wideText) action,
              ],
            ),
            if (canWithdraw && !hidden && wideText) action,
          ],
        ),
      ),
    );
  }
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
