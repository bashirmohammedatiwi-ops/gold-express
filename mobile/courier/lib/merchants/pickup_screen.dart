import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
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

  @override
  Widget build(BuildContext context) => OfPickup(
    widget.id,
    builder: (context, pickup) => AppScreen(
      title: placeName(pickup.merchantName, pickup.storeName),
      subtitle: 'طلب استلام، ${pickup.when}',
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
                onPressed: isBusy ? null : () => context.go('/merchants/pickups/${widget.id}/miss'),
              ),
            ),
          ],
        ),
      ],
      children: [
        if (pickup.isLate) const Notice('فات موعده. اتصل به قبل أن تذهب.', tone: Tone.warn),
        _PlaceTicket(pickup),
      ],
    ),
  );
}

/// كم عنده وأين، وعلى الكعب ما كتبه للمندوب
class _PlaceTicket extends StatelessWidget {
  const _PlaceTicket(this.pickup);
  final CourierPickup pickup;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.body.copyWith(color: context.palette.muted);
    final CourierPickup(:note, :address, :phone) = pickup;
    return Ticket(
      stub: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(note == null ? 'هاتفه' : 'ملاحظته', style: muted),
          Text(note ?? formatPhone(phone), style: Texts.strong),
        ],
      ),
      children: [
        MergeSemantics(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('جاهزة عنده', style: muted),
              Text(
                formatNumber(pickup.count),
                style: Texts.figure.copyWith(fontSize: 64, height: 1.15),
              ),
            ],
          ),
        ),
        if (address != null) Text(address, style: Texts.body.copyWith(fontSize: 17)),
        const SizedBox(height: 14),
        ReachMerchant(address: address, phone: phone),
      ],
    );
  }
}
