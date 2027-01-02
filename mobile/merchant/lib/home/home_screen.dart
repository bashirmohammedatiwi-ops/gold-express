import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../business/tools.dart';
import '../money/money_data.dart';
import '../money/wallet_privacy.dart';
import '../notices/notice_bell.dart';
import '../session/activation.dart';
import '../session/me.dart';
import '../shipments/kept_line.dart';
import '../shipments/kept_shipments.dart';
import '../shipments/shipment_data.dart';
import '../tabs.dart';
import '../store/no_internet_yet.dart';
import '../team/work_text.dart';
import 'needs.dart';
import 'next_card.dart';
import 'new_devices.dart';
import 'where_now.dart';

/// رئيسية صاحب الحساب ومدير المتجر: أين طلباته، ثم ما يعمله الآن، ثم ما ينتظر جوابه، ثم ماله
class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (now.isActivating) return const ActivationHome();
    final (all: needs, :missing) = needsOf(ref);
    final urgent = [
      for (final need in needs)
        if (need.isUrgent) need,
    ];
    final calm = [
      for (final need in needs)
        if (!need.isUrgent) need,
    ];
    final openedFrom = ref.watch(openedFromProvider);
    final hasMore = ref.watch(ordersProvider(neededOrders)).value?.nextCursor != null;
    return AppScreen(
      title: now.merchantName,
      subtitle: storesText(now.allStores, now.stores),
      actions: [
        const NoticeBell(),
        HeaderWord(Section.more.tab.label, () => context.go(Section.more.path)),
      ],
      onRefresh: () async {
        refreshNeeds(ref);
        ref.invalidate(countsProvider);
        await ref.read(countsProvider.future);
      },
      children: [
        if (!now.isMerchantActive)
          const Notice('حسابك متوقف الآن، فلا تُقبل طلبات جديدة.', tone: Tone.bad),
        ...newDevicesOf(ref),
        ?staleNotice(
          ref.watch(countsProvider),
          since: ref.watch(lastCountsProvider).value?.since,
          onRetry: () {
            refreshNeeds(ref);
            ref.invalidate(countsProvider);
          },
        ),
        if (openedFrom != null) const NoInternetYet(),
        const SectionTitle('أين طلباتك الآن'),
        const WhereNow(),
        if (ref.watch(keptHereProvider).isNotEmpty) const KeptLine(),
        // مندوب واقف عند زبون ينتظر كلمته، فقبل كل ما يُعمل
        for (final need in urgent) need.card(isFirst: need == urgent.first),
        const NextCard(),
        if (missing != null && (needs.isEmpty || missing.hasError) && openedFrom == null)
          MissingNeeds(missing),
        if (calm.isNotEmpty) ...[
          TitleWithAll(
            'ينتظر جوابك',
            count: '${calm.length}${hasMore ? '+' : ''}',
            onAll: calm.length > _shownNeeds || hasMore ? () => context.go('/home/needs') : null,
          ),
          for (final need in calm.take(_shownNeeds)) need.card(isFirst: false),
        ],
        if (now.can(MemberPower.moneyUse)) const _Money(),
        const QuickTools(),
      ],
    );
  }

  /// ما بعدها في شاشته، فلا ينزل ماله تحت قائمة طويلة
  static const _shownNeeds = 3;
}

/// رقم واحد عن المال: ما يستطيع أن يطلبه الآن، أو ما طلبه وينتظره
class _Money extends ConsumerWidget {
  const _Money();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final money = ref.watch(ownMoneyProvider).value;
    if (money == null) return const SizedBox.shrink();
    final hidden = ref.watch(walletHiddenProvider);
    final muted = Texts.body.copyWith(color: context.palette.muted);
    final amount = money.open?.amount ?? money.available;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        const SectionTitle('مالك'),
        AppCard(
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(switch (money.open) {
                    null => 'جاهز لك الآن',
                    OwnPayout(ownerBy: _?) => 'طلب متوقف، ينتظر قرارك',
                    OwnPayout(status: PayoutStatus.out) => 'خرج به من يسلّمه إليك',
                    OwnPayout(status: PayoutStatus.approved, method: PayoutMethod.sent) =>
                      'وافق الفرع، ونرسله إليك',
                    OwnPayout(status: PayoutStatus.approved) => 'جاهز في الفرع، فاحضر لتستلمه',
                    _ => 'طلبته، وينتظر موافقة الفرع',
                  }, style: muted),
                ),
                IconButton(
                  tooltip: hidden ? 'أظهر المبلغ' : 'أخفِ المبلغ',
                  onPressed: () => ref.read(walletHiddenProvider.notifier).toggle(),
                  icon: Icon(
                    hidden ? LucideIcons.eye : LucideIcons.eyeOff,
                    color: context.palette.muted,
                    size: 21,
                  ),
                ),
              ],
            ),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 12,
              runSpacing: 10,
              children: [
                Wrap(
                  spacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.end,
                  children: [
                    Text(
                      hidden ? '••••••' : formatNumber(amount),
                      semanticsLabel: hidden ? 'المبلغ مخفي' : null,
                      style: Texts.figure.copyWith(fontSize: 30, height: 1.2),
                    ),
                    const Text('دينار', style: Texts.strong),
                  ],
                ),
                AppButton(
                  'افتح المال',
                  kind: ButtonKind.plain,
                  isSmall: true,
                  onPressed: () => context.go(Section.money.path),
                ),
              ],
            ),
          ],
        ),
      ],
    );
  }
}
