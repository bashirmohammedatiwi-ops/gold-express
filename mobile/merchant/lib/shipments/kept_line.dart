import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../tabs.dart';
import 'kept_shipments.dart';

/// طلب كتبه وما زال في هاتفه ليس في أي عدد يأتي من السيرفر، فنقوله حيث يبحث عن طلباته.
/// تفاصيله وتصحيحه في «طلب جديد»
class KeptLine extends ConsumerWidget {
  const KeptLine({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final kept = ref.watch(keptHereProvider);
    if (kept.isEmpty) return const SizedBox.shrink();
    final refused = kept.where((one) => one.problem != null).length;
    final waiting = kept.length - refused;
    void open() => context.go(Section.add.path);
    return AppCard.rows([
      if (refused > 0)
        LineRow(
          title: 'لم تُقبل: ${formatNumber(refused)}',
          note: 'كتبتها بلا إنترنت، وفيها ما يُصحّح. افتحها.',
          mark: const DiamondIcon(LucideIcons.triangleAlert, tone: Tone.warn),
          onTap: open,
        ),
      if (waiting > 0)
        LineRow(
          title: 'في هاتفك ولم تُرسل بعد: ${formatNumber(waiting)}',
          note: 'تُرسل وحدها عند رجوع الإنترنت.',
          mark: const DiamondIcon(LucideIcons.cloudOff),
          onTap: open,
        ),
    ]);
  }
}

/// من لم يدخل بعد، أو فتح تطبيقه والإنترنت مقطوع، يطمئن أن ما كتبه لم يضع
class KeptHere extends ConsumerWidget {
  const KeptHere({super.key, required this.sentWhen});

  /// متى تُرسل، كما يعرفه في هذه الشاشة
  final String sentWhen;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final count = ref.watch(keptShipmentsProvider).value?.length ?? 0;
    return count == 0
        ? const SizedBox.shrink()
        : Notice(
            'طلبات لم تُرسل بعد: ${formatNumber(count)}. محفوظة في هذا الهاتف، $sentWhen',
            tone: Tone.warn,
          );
  }
}
