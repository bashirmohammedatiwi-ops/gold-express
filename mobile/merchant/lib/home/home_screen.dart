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
import '../shipments/shipment_data.dart';
import '../tabs.dart';
import '../team/work_text.dart';
import 'needs.dart';
import 'next_card.dart';
import 'where_now.dart';

/// رئيسية صاحب الحساب ومدير المتجر: ما يعمله الآن، ثم ما ينتظر جوابه، ثم أين طلباته، ثم ماله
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
        // مندوب واقف عند زبون ينتظر كلمته، فقبل كل شيء
        for (final need in urgent) need.card(isFirst: need == urgent.first),
        const NextCard(),
        if (missing != null && (needs.isEmpty || missing.hasError)) MissingNeeds(missing),
        if (calm.isNotEmpty) ...[
          TitleWithAll(
            'ينتظر جوابك',
            count: '${calm.length}${hasMore ? '+' : ''}',
            onAll: calm.length > _shownNeeds || hasMore ? () => context.go('/home/needs') : null,
          ),
          for (final need in calm.take(_shownNeeds)) need.card(isFirst: false),
        ],
        const SectionTitle('أين طلباتك الآن'),
        const WhereNow(),
        if (now.can(MemberPower.moneyUse)) const _Money(),
        const QuickTools(),
      ],
    );
  }

  /// ما بعدها في شاشته، فلا تنزل أماكن الطلبات تحت قائمة طويلة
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
                  child: Text(
                    money.open == null ? 'جاهز لك الآن' : 'طلبته، وينتظر الفرع',
                    style: muted,
                  ),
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
                    Text('دينار', style: muted),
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
