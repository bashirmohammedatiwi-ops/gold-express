import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import 'errands.dart';

/// طلب استلام واحد: يذهب إليه، ثم يبدأ العد، أو يكتب لماذا لم يستلم
class PickupScreen extends ConsumerStatefulWidget {
  const PickupScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<PickupScreen> createState() => _PickupScreenState();
}

class _PickupScreenState extends ConsumerState<PickupScreen> with Submitting {
  Api get _api => ref.read(apiProvider);
  Future<void> _refresh() => ref.read(daySyncProvider.notifier).now();

  Future<void> _setOut() => submit(() async {
    await _api.post('/pickups/${widget.id}/set-out');
    if (mounted) await _refresh();
  });

  Future<void> _start(CourierPickup pickup) => submit(() async {
    final CourierPickup(:merchantId, :storeId) = pickup;
    final count = await _api.post('/handovers', {'merchantId': merchantId, 'storeId': storeId});
    if (mounted) context.go('/merchants/counts/${count['id']}');
    if (mounted) await _refresh();
  });

  Future<void> _miss() async {
    final miss = await showSheet<PickupMiss>(
      context,
      title: 'لماذا لم تستلم؟',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          for (final miss in PickupMiss.values)
            if (miss != PickupMiss.unknown)
              Builder(
                builder: (context) => AppButton(
                  miss.label,
                  kind: ButtonKind.plain,
                  onPressed: () => Navigator.pop(context, miss),
                ),
              ),
        ],
      ),
    );
    if (miss == null) return;
    await submit(() async {
      await _api.post('/pickups/${widget.id}/miss', {'reason': miss.code});
      if (!mounted) return;
      showToast(context, 'عاد الطلب إلى الفرع');
      context.go('/merchants');
      await _refresh();
    });
  }

  @override
  Widget build(BuildContext context) {
    final pickup = ref
        .watch(workDayProvider)
        ?.server
        .errands
        .pickups
        .where((one) => one.id == widget.id)
        .firstOrNull;
    if (pickup == null) {
      return AppScreen(
        title: 'طلب استلام',
        onBack: () => context.go('/merchants'),
        children: const [
          AppCard(children: [Text('لم يعد هذا الطلب عندك.')]),
        ],
      );
    }
    return AppScreen(
      title: placeName(pickup.merchantName, pickup.storeName),
      subtitle: pickup.when,
      onBack: () => context.go('/merchants'),
      footer: [
        ?failureNotice,
        AppButton(
          'وصلت، ابدأ المسح',
          kind: ButtonKind.gold,
          icon: LucideIcons.scanBarcode,
          isBusy: isBusy,
          onPressed: () => _start(pickup),
        ),
        Row(
          spacing: 10,
          children: [
            if (!pickup.isOnWay)
              Expanded(
                child: AppButton(
                  'أنا في الطريق',
                  kind: ButtonKind.plain,
                  onPressed: isBusy ? null : _setOut,
                ),
              ),
            Expanded(
              child: AppButton(
                'لم أستلم',
                kind: ButtonKind.plain,
                onPressed: isBusy ? null : _miss,
              ),
            ),
          ],
        ),
      ],
      children: [
        CountedCard(pickup.count, 'جاهزة عنده'),
        if (pickup.isLate) const Notice('فات موعده. اتصل به قبل أن تذهب.', tone: Tone.warn),
        PlaceCard(address: pickup.address, phone: pickup.phone, note: pickup.note),
      ],
    );
  }
}
