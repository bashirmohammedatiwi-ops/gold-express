import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_figures.dart';
import 'manifests.dart';

/// كشف واحد: ما بقي معه منه أولاً، ثم كيف انتهت كل شحنة
class ManifestScreen extends ConsumerWidget {
  const ManifestScreen(this.id, {super.key});
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final file = ref.watch(manifestProvider(id));
    return AppScreen(
      title: 'كشف $id',
      subtitle: switch (file.value) {
        final file? => formatFullDay(file.day),
        null => null,
      },
      onBack: () => context.go('/account/me/manifests'),
      actions: [
        DownloadAction('my-manifest', filters: {'id': id}),
      ],
      onRefresh: () => ref.refresh(manifestProvider(id).future),
      children: [Loaded(file, onRetry: () => ref.invalidate(manifestProvider(id)), builder: _file)],
    );
  }

  Widget _file(OwnManifestFile file) {
    final left = [
      for (final item in file.items)
        if (item.ending == null) item,
    ];
    final ended = [
      for (final item in file.items)
        if (item.ending != null) item,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard(
          spacing: 0,
          children: [
            FactLine('خرجت بها', countParcels(file.count)),
            FactLine('الآن', _endings(file)),
            if (file.leftAt case final leftAt?) FactLine('وقت خروجك', formatMoment(leftAt)),
          ],
        ),
        if (left.isNotEmpty) ...[
          SectionTitle('ما زالت معك (${left.length})'),
          AppCard.rows(left.map(_row).toList()),
        ],
        if (ended.isNotEmpty) ...[
          SectionTitle('انتهت (${ended.length})'),
          AppCard.rows(ended.map(_row).toList()),
        ],
      ],
    );
  }

  static String _endings(OwnManifestFile file) => endingOf(
    left: file.left,
    delivered: file.delivered,
    returned: file.returned,
    gone: file.gone,
  );

  static Widget _row(OwnManifestFileItem item) => LineRow(
    mark: Dot(switch (item.ending) {
      ManifestEnding.delivered => Tone.good,
      ManifestEnding.lost => Tone.bad,
      null => Tone.warn,
      _ => Tone.neutral,
    }),
    title: item.recipientName ?? item.number,
    detail: item.ending?.label,
    note: [item.number, ?item.areaName].join('، '),
    aside: Text(formatNumber(item.codAmount), style: Texts.strong),
  );
}
