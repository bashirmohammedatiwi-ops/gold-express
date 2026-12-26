import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'batch_screen.dart';
import 'handover_data.dart';
import 'tasks.dart';

/// كل ما خرج من يده إلينا وما عاد إليه. كل سطر سند
class HandoversScreen extends ConsumerStatefulWidget {
  const HandoversScreen({super.key});

  @override
  ConsumerState<HandoversScreen> createState() => _HandoversScreenState();
}

class _HandoversScreenState extends ConsumerState<HandoversScreen> with Submitting {
  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'الاستلام والتسليم',
    onBack: () => backFromHandovers(context),
    onRefresh: () => ref.refresh(handoversProvider.future),
    children: [
      Loaded(
        ref.watch(handoversProvider),
        onRetry: () => ref.invalidate(handoversProvider),
        builder: (page) => page.items.isEmpty
            ? const AppCard(children: [Text('لا كشف بعد')])
            : AppCard.rows([for (final one in page.items) _HandoverRow(one)]),
      ),
      ?failureNotice,
      if (ref.watch(handoversProvider).value?.nextCursor != null)
        AppButton(
          'عرض الأقدم',
          kind: ButtonKind.quiet,
          isBusy: isBusy,
          onPressed: () => submit(ref.read(handoversProvider.notifier).more),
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
