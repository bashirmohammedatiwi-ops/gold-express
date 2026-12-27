import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/work_day.dart';
import '../session/session.dart';
import '../session/sign_out.dart';
import 'past_days.dart';

/// كم معه وكم له، وكل يوم سبق
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(courierProvider);
    final day = ref.watch(workDayProvider);
    final pages = ref.watch(pastDaysProvider);
    final past = ref.read(pastDaysProvider.notifier);
    final unsent = day?.unsent ?? 0;
    return AppScreen(
      title: 'نقدي',
      heading: _ToHandIn(cash: day?.cash ?? 0, commission: day?.server.commission ?? 0),
      actions: [
        DownloadAction('my-days', filters: {'cursor': ?past.oldestMonth}),
      ],
      onRefresh: () => ref.refresh(pastDaysProvider.future),
      footer: [
        AppButton(
          day?.server.state == DayState.closed ? 'إقفال اليوم' : 'أقفل يومك',
          kind: ButtonKind.plain,
          icon: LucideIcons.moon,
          onPressed: () => context.go('/closing'),
        ),
      ],
      children: [
        PagedRows(
          pages,
          emptyText: 'لم تسلّم شيئاً في هذا الشهر.',
          onRetry: () => ref.invalidate(pastDaysProvider),
          onMore: past.more,
          row: PastDayRow.new,
        ),
        AppCard.rows([
          LineRow(label: me.roleLabel, title: me.fullName, note: formatPhone(me.phone)),
          LineRow(
            label: 'فرعك',
            title: day?.server.branchName ?? me.branchName ?? '',
            note: switch (day?.server.branchPhone) {
              final phone? => formatPhone(phone),
              null => null,
            },
            mark: day?.server.branchPhone == null ? null : const Icon(LucideIcons.phone),
            onTap: switch (day?.server.branchPhone) {
              final phone? => () => launchUrl(Uri(scheme: 'tel', path: phone)),
              null => null,
            },
          ),
        ]),
        Text(
          'مكانك يُسجل مع كل نتيجة وكل بلاغ، ولا يُسجل بينها.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
        if (unsent > 0)
          Notice(
            '$unsent لم تصل السيرفر بعد. إذا خرجت تبقى في هاتفك، وتُرسل عندما تدخل أنت من جديد.',
            tone: Tone.warn,
          ),
        const SignOutButton(),
      ],
    );
  }
}

/// ما يسلّمه هو الكبير، والباقي يشرحه
class _ToHandIn extends StatelessWidget {
  const _ToHandIn({required this.cash, required this.commission});
  final int cash;
  final int commission;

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
          Text('تسلّم للمحاسب', style: muted),
          Text(
            formatNumber(cash - commission),
            style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
          ),
          Wrap(spacing: 24, children: [part('النقد معك', cash), part('عمولتك منه', commission)]),
        ],
      ),
    );
  }
}
