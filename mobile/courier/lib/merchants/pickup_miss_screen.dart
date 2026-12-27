import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import 'errands.dart';

/// لماذا لم يستلم. الاختيار وحده لا يعيد الطلب
class PickupMissScreen extends ConsumerStatefulWidget {
  const PickupMissScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<PickupMissScreen> createState() => _PickupMissScreenState();
}

class _PickupMissScreenState extends ConsumerState<PickupMissScreen> with Submitting {
  PickupMiss? _reason;

  Future<void> _giveBack(PickupMiss reason) => submit(() async {
    await ref.read(apiProvider).post('/pickups/${widget.id}/miss', {'reason': reason.code});
    if (!mounted) return;
    final sync = ref.read(daySyncProvider.notifier);
    showToast(context, 'عاد الطلب إلى الفرع');
    context.go('/merchants');
    await sync.now();
  });

  @override
  Widget build(BuildContext context) => OfPickup(
    widget.id,
    builder: (context, pickup) => AppScreen(
      title: 'لماذا لم تستلم؟',
      subtitle: placeName(pickup.merchantName, pickup.storeName),
      onBack: () => context.go('/merchants/pickups/${widget.id}'),
      footer: [
        ?failureNotice,
        AppButton(
          'أعد الطلب إلى الفرع',
          isBusy: isBusy,
          onPressed: switch (_reason) {
            final reason? => () => _giveBack(reason),
            null => null,
          },
        ),
      ],
      children: [
        for (final reason in PickupMiss.values)
          if (reason != PickupMiss.unknown)
            ChoiceRow(
              reason.label,
              isChosen: reason == _reason,
              onTap: () => setState(() => _reason = reason),
            ),
      ],
    ),
  );
}
