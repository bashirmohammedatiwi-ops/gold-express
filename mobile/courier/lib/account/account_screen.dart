import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import '../store/kept_lists.dart';
import 'commission_bars.dart';
import 'past_day_row.dart';
import 'past_days.dart';

/// كم معه وكم له، وكل يوم سبق
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider);
    final pages = ref.watch(pastDaysProvider);
    final past = ref.read(pastDaysProvider.notifier);
    final team = ref.watch(teamProvider).value;
    return AppScreen(
      title: 'نقدي',
      below: _ToHandIn(
        cash: day?.cash ?? 0,
        commission: day?.server.commission ?? 0,
        withOthers: team.cashOut,
        toWhom: team.toWhom,
      ),
      actions: [
        DownloadAction('my-days', filters: {'cursor': ?past.oldestMonth}),
        HeaderAction(LucideIcons.userRound, 'حسابي', () => context.go('/account/me')),
      ],
      onRefresh: () => ref.refresh(pastDaysProvider.future),
      footer: [
        AppButton(
          day?.server.state == DayState.closed ? 'إقفال اليوم' : 'أقفل يومك',
          icon: LucideIcons.moon,
          onPressed: () => context.go('/day/closing'),
        ),
      ],
      children: [
        if (team.members.isNotEmpty)
          AppCard.rows([
            LineRow(
              mark: const DiamondIcon(LucideIcons.users),
              title: 'مندوبون يعملون معي',
              note: team.members.map((one) => firstName(one.courierName)).join('، '),
              onTap: () => context.go('/account/team'),
            ),
          ]),
        if (pages.value case final page? when page.items.length > 1) CommissionBars(page.items),
        PagedRows(
          pages,
          emptyText: 'لم تسلّم شيئاً في هذا الشهر.',
          onRetry: () => ref.invalidate(pastDaysProvider),
          onMore: past.more,
          row: PastDayRow.new,
        ),
      ],
    );
  }
}

/// ما يسلّمه هو الكبير، والباقي يشرحه
class _ToHandIn extends StatelessWidget {
  const _ToHandIn({
    required this.cash,
    required this.commission,
    required this.withOthers,
    required this.toWhom,
  });

  /// كل ما عليه، ومنه ما في جيوب من يعمل معه
  final int cash;
  final int commission;
  final int withOthers;
  final String toWhom;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.small.copyWith(color: Palette.onHeroMuted);
    final strong = Texts.strong.copyWith(color: Palette.onHero);
    Widget part(String label, int amount) => Text.rich(
      TextSpan(
        text: '$label ',
        style: muted,
        children: [TextSpan(text: formatNumber(amount), style: strong)],
      ),
    );
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('تسلّم $toWhom', style: muted),
          Text(
            formatNumber(cash - commission),
            style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
          ),
          Wrap(
            spacing: 24,
            children: [
              part('النقد معك', cash - withOthers),
              if (withOthers > 0) part('مع من يعمل معك', withOthers),
              part('عمولتك منه', commission),
            ],
          ),
        ],
      ),
    );
  }
}
