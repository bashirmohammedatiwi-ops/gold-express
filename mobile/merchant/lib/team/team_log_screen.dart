import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'team_data.dart';

/// كل فعل في الحساب باسم صاحبه. لصاحب الحساب وحده
class TeamLogScreen extends ConsumerStatefulWidget {
  const TeamLogScreen({super.key, this.memberId});

  /// غائب: الفريق كله
  final int? memberId;

  @override
  ConsumerState<TeamLogScreen> createState() => _TeamLogScreenState();
}

class _TeamLogScreenState extends ConsumerState<TeamLogScreen> with Submitting {
  @override
  Widget build(BuildContext context) {
    final memberId = widget.memberId;
    final log = teamLogProvider(memberId);
    return AppScreen(
      title: 'من فعل ماذا',
      subtitle: memberId == null ? 'كل الفريق' : 'ما فعله هذا الموظف',
      onBack: () => context.go(memberId == null ? '/account/team' : '/account/team/$memberId'),
      actions: [if (memberId == null) const DownloadAction('my-team-log')],
      onRefresh: () => ref.refresh(log.future),
      children: [
        Loaded(
          ref.watch(log),
          onRetry: () => ref.invalidate(log),
          builder: (page) => page.items.isEmpty
              ? const AppCard(children: [Text('لا حركة بعد')])
              : AppCard.rows([for (final entry in page.items) _Entry(entry)]),
        ),
        ?failureNotice,
        if (ref.watch(log).value?.nextCursor != null)
          AppButton(
            'عرض الأقدم',
            kind: ButtonKind.quiet,
            isBusy: isBusy,
            onPressed: () => submit(ref.read(log.notifier).more),
          ),
      ],
    );
  }
}

class _Entry extends StatelessWidget {
  const _Entry(this.entry);
  final TeamLog entry;

  @override
  Widget build(BuildContext context) => LineRow(
    title: [entry.title, ?entry.entityLabel].join(': '),
    note: entry.actorName ?? 'النظام',
    aside: Text(formatMoment(entry.at), style: Texts.small.copyWith(color: context.palette.muted)),
  );
}
