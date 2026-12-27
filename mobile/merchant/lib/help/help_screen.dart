import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../session/me.dart';
import 'compensation_row.dart';
import 'help_data.dart';
import 'ticket_row.dart';

/// المساعدة: ما ينتظر رده أولاً، ثم «عن ماذا؟»، ثم طلباته السابقة
class HelpScreen extends ConsumerWidget {
  const HelpScreen({super.key});

  /// يكفي لأول نظرة، والباقي في القائمة
  static const _most = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final found = ref.watch(helpProvider);
    final help = found.value;
    final phone = help?.branchPhone;
    return AppScreen(
      title: 'المساعدة',
      subtitle: help == null ? null : _hours(help),
      startsWithCard: help?.decisions.isNotEmpty ?? false,
      onRefresh: () {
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
        for (final one in help?.decisions ?? const <OwnCompensation>[])
          DecisionCard(one, key: ValueKey(one.id)),
        Semantics(header: true, child: const Text('عن ماذا؟', style: Texts.title)),
        AppCard.rows([
          if (now.can(MemberPower.shipmentsRead) && now.mayReport(OwnProblem.late))
            LineRow(
              title: 'شحنة',
              note: 'ضاعت، تالفة، ناقصة، تأخرت',
              mark: const Icon(LucideIcons.package, size: 26),
              onTap: () => context.push('/help/shipments'),
            ),
          if (now.can(MemberPower.moneyUse))
            LineRow(
              title: 'المال',
              note: 'متى يصلني، أو مبلغ غير صحيح',
              mark: const Icon(LucideIcons.wallet, size: 26),
              onTap: () => context.go('/money'),
            ),
          if (now.mayReport(OwnProblem.person))
            LineRow(
              title: OwnProblem.person.label,
              note: 'لا يراها الشخص نفسه',
              mark: const Icon(LucideIcons.messageSquareWarning, size: 26),
              onTap: () => context.push('/help/person'),
            ),
          if (now.mayReport(OwnProblem.other))
            LineRow(
              title: 'شيء آخر',
              note: 'اكتب ما تريد بكلامك',
              mark: const Icon(LucideIcons.messageCircle, size: 26),
              onTap: () => context.push('/help/write'),
            ),
        ]),
        Loaded(
          ref.watch(ticketsProvider),
          onRetry: () => ref.invalidate(ticketsProvider),
          builder: (page) => _Before(
            tickets: page.items.take(_most).toList(),
            hasMore: page.items.length > _most,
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
      if (hasMore) LineRow(title: 'كل طلباتك', onTap: () => context.push('/help/tickets')),
      if (seesCompensations)
        LineRow(title: 'التعويضات', onTap: () => context.push('/help/compensations')),
    ];
    if (rows.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        Semantics(header: true, child: const Text('طلباتك السابقة', style: Texts.title)),
        AppCard.rows(rows),
      ],
    );
  }
}
