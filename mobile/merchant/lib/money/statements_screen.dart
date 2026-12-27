import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'money_data.dart';
import 'statement_row.dart';

/// كل دفعة للتاجر، الأحدث أولاً
class StatementsScreen extends ConsumerWidget {
  const StatementsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'كل الكشوف',
    onBack: () => context.go('/money'),
    actions: [
      if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
        const DownloadAction('my-payouts'),
    ],
    onRefresh: () => ref.refresh(statementsProvider.future),
    children: [
      PagedRows(
        ref.watch(statementsProvider),
        emptyText: 'لا كشف بعد',
        onRetry: () => ref.invalidate(statementsProvider),
        onMore: () => ref.read(statementsProvider.notifier).more(),
        row: StatementRow.new,
      ),
    ],
  );
}
