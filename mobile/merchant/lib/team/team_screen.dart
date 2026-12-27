import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'team_data.dart';
import 'work_text.dart';

/// حال الموظف بجملة، ولونها
(Tone, String) stateOf(TeamMember member) => switch (member.state) {
  TeamMemberState.active => (
    Tone.good,
    member.lastSeenAt == null ? 'لم يدخل بعد' : 'دخل ${formatMoment(member.lastSeenAt!)}',
  ),
  TeamMemberState.invited => (Tone.warn, 'لم يقبل الدعوة بعد'),
  TeamMemberState.inviteEnded => (Tone.neutral, 'انتهت دعوته ولم يدخل'),
  TeamMemberState.stopped => (
    Tone.bad,
    switch (member.stopReason) {
      TeamMemberStopReason.idle => 'توقف وحده: لم يدخل 60 يوماً',
      TeamMemberStopReason.support => 'أوقفناه بطلبك',
      _ => 'موقوف',
    },
  ),
  TeamMemberState.unknown => (Tone.neutral, ''),
};

class TeamScreen extends ConsumerWidget {
  const TeamScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final team = ref.watch(teamProvider);
    final now = ref.watch(nowProvider);
    final working = team.value?.members.where((one) => one.state == TeamMemberState.active).length;
    return AppScreen(
      title: 'فريقي',
      subtitle: working == null ? null : 'يعمل الآن: $working',
      onBack: () => context.go('/account'),
      actions: [
        if (now.can(MemberPower.accountOwn))
          HeaderAction(LucideIcons.history, 'من فعل ماذا', () => context.go('/account/team/log')),
        if (now.can(MemberPower.exportsDownload)) const DownloadAction('my-team'),
      ],
      onRefresh: () => ref.refresh(teamProvider.future),
      footer: [
        AppButton(
          'أضف موظفاً',
          icon: LucideIcons.userPlus,
          kind: ButtonKind.gold,
          onPressed: () => context.go('/account/team/add'),
        ),
      ],
      children: [
        Loaded(
          team,
          onRetry: () => ref.invalidate(teamProvider),
          builder: (team) => AppCard.rows([for (final member in team.members) _MemberRow(member)]),
        ),
      ],
    );
  }
}

class _MemberRow extends StatelessWidget {
  const _MemberRow(this.member);
  final TeamMember member;

  @override
  Widget build(BuildContext context) {
    final (tone, state) = stateOf(member);
    final stores = member.job == MemberJob.owner
        ? ''
        : '، ${storesText(member.allStores, member.stores)}';
    return LineRow(
      title: member.fullName,
      detail: '${member.job.label}$stores',
      note: state,
      mark: _Letter(member.fullName, tone),
      onTap: member.canManage ? () => context.go('/account/team/${member.id}') : null,
    );
  }
}

/// أول حرف من اسمه بلون حاله. والحال مكتوبة بجانبه
class _Letter extends StatelessWidget {
  const _Letter(this.name, this.tone);
  final String name;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    // من يعمل بلون التطبيق، فلا يلفت إلا من ينتظر أو توقف
    final (ground, ink) = (tone == Tone.good ? Tone.neutral : tone).colors(context.palette);
    return ExcludeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(color: ground, borderRadius: context.shape.control),
        child: SizedBox.square(
          dimension: 44,
          child: Center(
            child: FittedBox(
              child: Text(name.characters.first, style: Texts.title.copyWith(color: ink)),
            ),
          ),
        ),
      ),
    );
  }
}
