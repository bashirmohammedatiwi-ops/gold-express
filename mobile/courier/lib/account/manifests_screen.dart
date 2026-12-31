import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'manifests.dart';

/// كل قائمة خرج بها، برقمها الذي على ورقته. يرجع إليها إذا سُئل عن شحنة قديمة
class ManifestsScreen extends ConsumerStatefulWidget {
  const ManifestsScreen({super.key});

  @override
  ConsumerState<ManifestsScreen> createState() => _ManifestsScreenState();
}

class _ManifestsScreenState extends ConsumerState<ManifestsScreen> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final pages = manifestsProvider(_query);
    return AppScreen(
      title: 'كشوف التوزيع',
      onBack: () => context.go('/account/me'),
      onRefresh: () => ref.refresh(pages.future),
      children: [
        SearchBox(
          hint: 'رقم الكشف، أو رقم شحنة فيه',
          query: _query,
          onSearch: (query) => setState(() => _query = query),
        ),
        PagedRows(
          ref.watch(pages),
          emptyText: _query.isEmpty
              ? 'لم تخرج بقائمة بعد. يظهر هنا كل ما يمسحه المخزن باسمك.'
              : 'لا كشف لك بهذا الرقم.',
          onRetry: () => ref.invalidate(pages),
          onMore: ref.read(pages.notifier).more,
          row: _row,
        ),
      ],
    );
  }

  Widget _row(Manifest one) => LineRow(
    mark: Dot(one.left > 0 ? Tone.warn : Tone.good),
    title: formatDay(one.day),
    detail: endingOf(
      left: one.left,
      delivered: one.delivered,
      returned: one.returned,
      gone: one.gone,
    ),
    note: 'كشف ${one.id}، ${countParcels(one.count)}',
    onTap: () => context.go('/account/me/manifests/${one.id}'),
  );
}
