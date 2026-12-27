import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/work_day.dart';
import 'errands.dart';

/// راجع يسلّمه للتاجر، وهو من يؤكده. المندوب لا يؤكد خروج شيء من عهدته
class ReturnedToHim extends ConsumerWidget {
  const ReturnedToHim(this.count, {super.key});
  final Handover count;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider)?.server;
    final place = day?.errands.counts.where((one) => one.id == count.id).firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        BigCount(count.count, 'راجعة تسلّمها له'),
        const Text(
          'اعددها أمامه، ثم يفتح تطبيقه ويؤكد.',
          textAlign: TextAlign.center,
          style: Texts.strong,
        ),
        AppCard.rows([
          for (final item in count.items)
            LineRow(
              mark: const DiamondIcon.back(LucideIcons.packageOpen),
              title: item.recipientName ?? item.number,
              note: [?item.areaName, item.number].join('، '),
            ),
        ]),
        if (place != null) ...[
          if (place.address case final address?) Text(address, textAlign: TextAlign.center),
          ReachMerchant(address: place.address, phone: place.phone),
        ],
        if (day?.branchPhone case final phone?)
          AppButton(
            'التاجر بلا تطبيق؟ اتصل بالفرع',
            kind: ButtonKind.plain,
            icon: LucideIcons.phone,
            onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
          ),
        Text(
          'لم يستلمها؟ أعدها إلى موظف المخزن.',
          textAlign: TextAlign.center,
          style: Texts.small.copyWith(color: Palette.onHeroMuted),
        ),
      ],
    );
  }
}
