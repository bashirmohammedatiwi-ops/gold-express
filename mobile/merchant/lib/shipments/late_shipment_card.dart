import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'order_row.dart';
import 'shipment_data.dart';

/// كتبها موظف بلا إنترنت، ووصلت بعد أن خرج من عمله
final lateShipmentsProvider = FutureProvider.autoDispose<List<LateShipment>>((ref) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  final late = await ref.read(apiProvider).getList('/merchant-app/late-shipments');
  return late.map(LateShipment.fromJson).toList();
});

/// لا تُنشأ حتى يقبلها صاحب الحساب
class LateShipmentCard extends ConsumerStatefulWidget {
  const LateShipmentCard(this.shipment, {super.key});
  final LateShipment shipment;

  @override
  ConsumerState<LateShipmentCard> createState() => _LateShipmentCardState();
}

class _LateShipmentCardState extends ConsumerState<LateShipmentCard> with Submitting {
  Future<void> _answer(String step, String done) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/late-shipments/${widget.shipment.id}/$step'),
    );
    if (!mounted || !isDone) return;
    ref.invalidate(lateShipmentsProvider);
    refreshShipments(ref);
    showToast(context, done);
  }

  @override
  Widget build(BuildContext context) {
    final late = widget.shipment;
    final amount = late.codAmount == 0 ? 'مدفوعة' : formatNumber(late.codAmount);
    return AppCard(
      tone: CardTone.waiting,
      children: [
        const Text('شحنة تنتظر قبولك', style: Texts.title),
        Text('${late.recipientName}: $amount', style: Texts.strong),
        Text(
          'كتبها ${late.memberName} بلا إنترنت ${formatMoment(late.writtenAt)}، ووصلت بعد خروجه من العمل.',
        ),
        Text(
          [
            '${placeText(late.governorate, late.areaName)}، ${late.address}',
            formatPhone(late.recipientPhone),
            ?late.storeName,
          ].join('\n'),
          style: Texts.small,
        ),
        ?failureNotice,
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton(
                'أنشئها',
                isBusy: isBusy,
                onPressed: () => _answer('create', 'أُنشئت شحنة ${late.recipientName}'),
              ),
            ),
            Expanded(
              child: AppButton(
                'احذفها',
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: () => _answer('delete', 'حُذفت'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
