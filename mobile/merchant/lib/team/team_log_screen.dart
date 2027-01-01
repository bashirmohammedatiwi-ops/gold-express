import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'team_data.dart';

/// كل فعل في الحساب باسم صاحبه. لصاحب الحساب وحده
class TeamLogScreen extends ConsumerWidget {
  const TeamLogScreen({super.key, this.memberId});

  /// غائب: الفريق كله
  final int? memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final log = teamLogProvider(memberId);
    return AppScreen(
      title: 'من فعل ماذا',
      subtitle: memberId == null ? 'كل الفريق' : 'عمل موظف واحد',
      onBack: () => context.go(memberId == null ? '/account/team' : '/account/team/$memberId'),
      actions: [if (memberId == null) const DownloadAction('my-team-log')],
      onRefresh: () => ref.refresh(log.future),
      children: [
        PagedRows(
          ref.watch(log),
          emptyText: 'لا حركة بعد',
          onRetry: () => ref.invalidate(log),
          onMore: () => ref.read(log.notifier).more(),
          row: _Entry.new,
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
    title: [inOrderWords(entry.title), ?entry.entityLabel].join(': '),
    note: entry.actorName ?? 'النظام',
    aside: Text(formatMoment(entry.at), style: Texts.small.copyWith(color: context.palette.muted)),
  );
}
