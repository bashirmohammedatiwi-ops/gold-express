import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/kept_shipments.dart';

/// ما لم يصل السيرفر بعد: ما ينتظر الإنترنت يُرسل وحده، وما رُفض يُصحح أو يُحذف
class KeptCard extends ConsumerWidget {
  const KeptCard({super.key, required this.onFix});
  final void Function(KeptShipment kept) onFix;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final kept = ref.watch(keptHereProvider);
    final byOthers = ref.watch(keptByOthersProvider);
    if (kept.isEmpty && byOthers.isEmpty) return const SizedBox.shrink();
    final waiting = kept.where((one) => one.problem == null).toList();
    return AppCard.rows([
      if (waiting.isNotEmpty)
        LineRow(
          title: 'تنتظر الإنترنت: ${waiting.length}',
          note: 'محفوظة في هاتفك، وتُرسل وحدها.',
          aside: const Icon(LucideIcons.cloudOff, size: 21),
        ),
      for (final MapEntry(key: name, value: count) in byOthers.entries)
        LineRow(
          title: 'كتبها $name ولم تُرسل: $count',
          note: 'محفوظة في هذا الهاتف، وتُرسل عندما يدخل.',
          aside: const Icon(LucideIcons.cloudOff, size: 21),
        ),
      for (final one in kept)
        if (one.problem case final problem?)
          LineRow(
            title: one.recipientName,
            note: 'لم تُقبل: $problem',
            onTap: () => showSheet<void>(
              context,
              title: 'شحنة ${one.recipientName}',
              child: _Refused(one, problem, onFix: () => onFix(one)),
            ),
          ),
    ]);
  }
}

class _Refused extends ConsumerWidget {
  const _Refused(this.kept, this.problem, {required this.onFix});
  final KeptShipment kept;
  final String problem;
  final VoidCallback onFix;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      Text('كتبتها ${formatMoment(kept.writtenAt)}، ولم تُقبل: $problem'),
      AppButton(
        'صحّحها',
        kind: ButtonKind.gold,
        onPressed: () {
          Navigator.pop(context);
          onFix();
        },
      ),
      AppButton(
        'احذفها',
        kind: ButtonKind.quiet,
        onPressed: () async {
          await ref.read(keptShipmentsProvider.notifier).drop(kept.requestId);
          if (context.mounted) Navigator.pop(context);
        },
      ),
    ],
  );
}
