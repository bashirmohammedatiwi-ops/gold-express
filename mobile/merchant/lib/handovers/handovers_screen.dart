import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'batch_screen.dart';
import 'handover_data.dart';
import 'tasks.dart';

/// كل ما خرج من يده إلينا وما عاد إليه. كل سطر سند
class HandoversScreen extends ConsumerWidget {
  const HandoversScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'الاستلام والتسليم',
    onBack: () => backFromHandovers(context),
    onRefresh: () => ref.refresh(handoversProvider.future),
    children: [
      PagedRows(
        ref.watch(handoversProvider),
        emptyText: 'لا كشف بعد',
        onRetry: () => ref.invalidate(handoversProvider),
        onMore: () => ref.read(handoversProvider.notifier).more(),
        row: _HandoverRow.new,
      ),
    ],
  );
}

class _HandoverRow extends StatelessWidget {
  const _HandoverRow(this.handover);
  final OwnHandoverRow handover;

  @override
  Widget build(BuildContext context) => LineRow(
    title: '${handover.kind.title}: ${formatNumber(handover.count)}',
    note: [?handover.storeName, formatMoment(handover.at)].join('، '),
    mark: Dot(handover.confirmedByName == null ? Tone.warn : Tone.good),
    aside: Text(switch (handover.confirmedByName) {
      final name? => firstName(name),
      null => 'ينتظرك',
    }, style: Texts.small.copyWith(color: context.palette.muted)),
    onTap: () => context.push('/handovers/${handover.id}'),
  );
}
