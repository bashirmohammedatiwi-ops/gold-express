import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../session/me.dart';
import '../tabs.dart';
import 'compensation_row.dart';
import 'help_data.dart';
import 'ticket_attention.dart';
import 'ticket_row.dart';

/// المساعدة: ما ينتظر رده أولاً، ثم «عن ماذا؟»، ثم طلباته السابقة
class HelpScreen extends ConsumerWidget {
  const HelpScreen({super.key});

  /// يكفي لأول نظرة، والباقي في القائمة
  static const _most = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.usesHelp || now.isActivating) {
      return AppScreen(
        title: 'المساعدة',
        onBack: () => context.go(Section.firstFor(now).path),
        children: const [Notice('المساعدة غير متاحة لهذا الحساب.')],
      );
    }
    final found = ref.watch(helpProvider);
    final tickets = ref.watch(ticketsProvider);
    final scope = (
      member: now.memberId,
      money: now.can(MemberPower.moneyUse),
      owner: now.can(MemberPower.accountOwn),
      shipments: now.can(MemberPower.shipmentsRead),
    );
    // الشريط يحتفظ بشاشة المساعدة في الذاكرة. لا نطلب المعاينة وراء شاشة أخرى.
    final preview = TickerMode.valuesOf(context).enabled
        ? ref.watch(attentionProvider(scope))
        : null;
    if ([
      found.error,
      tickets.error,
      preview?.error,
    ].any((error) => error is ApiFailure && (error.status == 401 || error.status == 403))) {
      return AppScreen(
        title: 'المساعدة',
        onBack: () => context.go(Section.firstFor(now).path),
        children: [
          const Notice('تعذّر عرض طلباتك في الحساب الحالي.'),
          AppButton(
            'حاول مرة ثانية',
            onPressed: () {
              ref.invalidate(helpProvider);
              ref.invalidate(ticketsProvider);
              ref.invalidate(attentionProvider(scope));
            },
          ),
        ],
      );
    }
    final attention = preview?.value;
    final featured = {for (final item in attention?.items ?? const <OwnTicketRow>[]) item.id};
    final canOpen = now.can(MemberPower.shipmentsRead) && now.mayReport(OwnProblem.late);
    final help = found.isReloading ? null : found.value;
    final phone = help?.branchPhone;
    return AppScreen(
      title: 'كيف نساعدك؟',
      onBack: Section.home.isFor(now) ? () => context.go('/home') : null,
      subtitle: help == null ? null : _hours(help),
      actions: [
        if (canOpen)
          HeaderAction(
            LucideIcons.packagePlus,
            'تذكرة جديدة لشحنة',
            () => context.push('/help/shipments'),
          ),
        HeaderAction(LucideIcons.history, 'سجل الطلبات', () => context.push('/help/tickets')),
      ],
      onRefresh: () {
        ref.invalidate(attentionProvider(scope));
        ref.invalidate(ticketsProvider);
        return ref.refresh(helpProvider.future);
      },
      footer: [
        if (phone != null)
          AppButton(
            'اتصل بـ${help!.branchName}',
            icon: LucideIcons.phone,
            onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
          ),
      ],
      children: [
        if (attention != null) AttentionCard(attention),
        for (final one in help?.decisions ?? const <OwnCompensation>[])
          DecisionCard(one, key: ValueKey(one.id)),
        const SectionTitle('طلب جديد'),
        TileGrid([
          if (canOpen)
            ChoiceTile(
              'شحنة',
              note: 'تذكرة حسب حالة الشحنة',
              icon: LucideIcons.package,
              onTap: () => context.push('/help/shipments'),
            ),
          if (now.can(MemberPower.moneyUse))
            ChoiceTile(
              'المال',
              note: 'متى يصلني، أو مبلغ خطأ',
              icon: LucideIcons.wallet,
              onTap: () => context.go('/money'),
            ),
          if (now.mayReport(OwnProblem.person))
            ChoiceTile(
              OwnProblem.person.label,
              note: 'لا يراها هو',
              icon: LucideIcons.userX,
              tone: Tone.warn,
              onTap: () => context.push('/help/person'),
            ),
          if (now.mayReport(OwnProblem.other))
            ChoiceTile(
              'شيء آخر',
              note: 'اكتبه بكلامك',
              icon: LucideIcons.penLine,
              onTap: () => context.push('/help/write'),
            ),
        ]),
        if (!tickets.isReloading)
          Loaded(
            tickets,
            onRetry: () => ref.invalidate(ticketsProvider),
            builder: (page) => _Before(
              tickets: page.items.where((item) => !featured.contains(item.id)).take(_most).toList(),
              hasMore: page.items.isNotEmpty || page.nextCursor != null,
              seesCompensations: now.seesCompensations,
            ),
          ),
      ],
    );
  }

  static String _hours(OwnHelp help) => '${_hour(help.opensAt)} إلى ${_hour(help.closesAt)}';

  static String _hour(int hour) => switch (hour) {
    0 || 24 => '12 ليلاً',
    12 => '12 ظهراً',
    < 12 => '$hour صباحاً',
    _ => '${hour - 12} مساءً',
  };
}

class _Before extends StatelessWidget {
  const _Before({required this.tickets, required this.hasMore, required this.seesCompensations});
  final List<OwnTicketRow> tickets;
  final bool hasMore;
  final bool seesCompensations;

  @override
  Widget build(BuildContext context) {
    final rows = [
      for (final ticket in tickets) TicketRow(ticket),
      if (hasMore)
        LineRow(
          title: 'كل طلباتك',
          note: 'ابحث حسب الحالة أو الموضوع أو الشحنة',
          mark: const DiamondIcon(LucideIcons.search),
          onTap: () => context.push('/help/tickets'),
        ),
      if (seesCompensations)
        LineRow(
          title: 'التعويضات',
          note: 'ما قررناه، وجوابك',
          mark: const DiamondIcon(LucideIcons.shieldCheck, tone: Tone.good),
          onTap: () => context.push('/help/compensations'),
        ),
    ];
    if (rows.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [if (tickets.isNotEmpty) const SectionTitle('أحدث طلباتك'), AppCard.rows(rows)],
    );
  }
}
