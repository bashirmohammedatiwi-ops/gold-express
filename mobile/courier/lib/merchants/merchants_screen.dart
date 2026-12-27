import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import 'errands.dart';

/// من يمر عليه من التجار: يستلم منه، أو يسلّمه راجعه
class MerchantsScreen extends ConsumerWidget {
  const MerchantsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final errands = ref.watch(workDayProvider)?.server.errands;
    if (errands == null) return const SizedBox.shrink();
    final CourierErrands(:pickups, :counts, :taken) = errands;
    final byKind = {
      for (final kind in HandoverKind.values)
        kind: counts.where((count) => count.kind == kind).toList(),
    };
    final counting = byKind[HandoverKind.pickup]!;
    final returns = byKind[HandoverKind.returnValue]!;
    return AppScreen(
      title: 'التجار',
      subtitle: errands.inWords,
      startsWithCard: (pickups.isEmpty && counts.isEmpty),
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        AppButton(
          'استلم من تاجر لم يطلب',
          kind: ButtonKind.plain,
          icon: LucideIcons.scanBarcode,
          onPressed: () => context.go('/merchants/label'),
        ),
      ],
      children: [
        if (pickups.isEmpty && counts.isEmpty)
          const AppCard(
            children: [
              Text('لا طلب استلام لك الآن', style: Texts.strong),
              Text('إذا أعطاك تاجر شحنات بلا طلب، امسح أول ملصق منها.'),
            ],
          ),
        if (pickups.isNotEmpty || counting.isNotEmpty) ...[
          const SectionTitle('تستلم منهم'),
          AppCard.rows([
            for (final count in counting) _CountRow(count),
            for (final pickup in pickups)
              LineRow(
                mark: DiamondIcon(
                  LucideIcons.packagePlus,
                  tone: pickup.isLate ? Tone.bad : Tone.neutral,
                ),
                title: placeName(pickup.merchantName, pickup.storeName),
                detail: pickup.isLate ? '${pickup.when}، متأخر' : pickup.when,
                note: ['${pickup.count} جاهزة', ?pickup.address].join('، '),
                onTap: () => context.go('/merchants/pickups/${pickup.id}'),
              ),
          ]),
        ],
        if (returns.isNotEmpty) ...[
          const SectionTitle('تسلّمهم رواجعهم'),
          AppCard.rows([for (final count in returns) _CountRow(count)]),
        ],
        if (taken > 0)
          Notice('معك $taken من التجار. سلّمها للمخزن، فلا يُقفل يومك وهي معك.', tone: Tone.warn),
      ],
    );
  }
}

class _CountRow extends StatelessWidget {
  const _CountRow(this.count);
  final CourierCount count;

  @override
  Widget build(BuildContext context) => LineRow(
    mark: count.kind == HandoverKind.returnValue
        ? const DiamondIcon.back(LucideIcons.packageOpen)
        : const DiamondIcon(LucideIcons.scanBarcode, tone: Tone.warn),
    title: placeName(count.merchantName, count.storeName),
    detail: switch (count) {
      CourierCount(kind: HandoverKind.returnValue) => '${count.count} راجعة معك',
      CourierCount(status: HandoverStatus.confirming) => 'ينتظر تأكيد ${count.count}',
      _ => 'مسحت ${count.count}، ولم تنته',
    },
    note: count.address,
    onTap: () => context.go('/merchants/counts/${count.id}'),
  );
}
