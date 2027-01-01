import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'handover_data.dart';
import 'handovers_screen.dart';

/// رواجع وصلت إليه وتنتظر أن يستلمها، ورواجع كتب موظفنا اسم من استلمها عنه
class ReturnsToTake extends StatelessWidget {
  const ReturnsToTake(this.work, {super.key});
  final OwnHandoverWork work;

  @override
  Widget build(BuildContext context) {
    final waiting = [
      for (final one in work.confirms)
        if (one.kind != HandoverKind.pickup) one,
    ];
    if (waiting.isEmpty && work.toCheck.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        const SectionTitle('رواجع تستلمها'),
        for (final one in waiting)
          AppCard(
            children: [
              Text(countOrders(one.count), style: Texts.strong),
              Text(
                [
                  switch (one.courierName) {
                    final courier? => 'مع المندوب $courier. افتحها وتأكد منها أمامه.',
                    null => 'في فرعنا. تستلمها من هناك.',
                  },
                  ?one.storeName,
                ].join(' '),
                style: Texts.body.copyWith(color: context.palette.muted),
              ),
              AppButton(
                'استلم الرواجع',
                icon: LucideIcons.packageOpen,
                kind: ButtonKind.brand,
                onPressed: () => context.push('/handovers/${one.id}'),
              ),
            ],
          ),
        ToCheckRows(work.toCheck),
      ],
    );
  }
}

/// رواجع كتب موظفنا اسم من استلمها. يراجعها صاحبها ما دام له أن يعترض
class ToCheckRows extends StatelessWidget {
  const ToCheckRows(this.returns, {super.key});
  final List<OwnHandoverRow> returns;

  @override
  Widget build(BuildContext context) => returns.isEmpty
      ? const SizedBox.shrink()
      : AppCard.rows([
          for (final one in returns)
            LineRow(
              title: 'رواجع استلمها ${one.confirmedByName}: ${formatNumber(one.count)}',
              note: [
                'بلا تطبيق. راجعها قبل ${formatMoment(one.objectBy!)}',
                ?one.storeName,
              ].join('، '),
              mark: const Dot(Tone.warn),
              onTap: () => context.push('/handovers/${one.id}'),
            ),
        ]);
}

/// آخر ما خرج من يده وما عاد إليه، وكله في شاشته
class HandedBefore extends ConsumerWidget {
  const HandedBefore({super.key});
  static const _shown = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final before = [
      for (final one in ref.watch(handoversProvider).value?.items ?? const <OwnHandoverRow>[])
        if (one.confirmedByName != null) one,
    ];
    if (before.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Row(
          children: [
            const Expanded(child: SectionTitle('ما سلّمته سابقاً')),
            AppButton(
              'كلها',
              kind: ButtonKind.quiet,
              isSmall: true,
              onPressed: () => context.push('/handovers'),
            ),
          ],
        ),
        AppCard.rows([for (final one in before.take(_shown)) HandoverLine(one)]),
      ],
    );
  }
}
