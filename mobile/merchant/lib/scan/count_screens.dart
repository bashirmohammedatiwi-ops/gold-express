import 'dart:math' as math;

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/batch_screen.dart';
import '../handovers/handover_data.dart';
import '../session/me.dart';
import 'count_parcels.dart';
import 'parcel_photo.dart';

/// تُقرأ مرة عند فتح الشاشة، فلا يتغير ما يعدّه تحت يده
final _readyParcelsProvider = FutureProvider.autoDispose.family<List<OwnParcel>, int?>((
  ref,
  storeId,
) async {
  ref.watch(workplaceProvider);
  final parcels = await ref.read(apiProvider).getList('/merchant-app/ready-parcels', {
    'storeId': storeId,
  });
  return parcels.map(OwnParcel.fromJson).toList();
});

/// قبل أن يصل المندوب: هل كل ما سجّله مغلّف وأمامه؟ ويصوّر منها ما يريد
class ReadyCountScreen extends ConsumerWidget {
  const ReadyCountScreen({super.key, this.storeId});
  final int? storeId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final ready = _readyParcelsProvider(storeId);
    final places = ref.watch(handoverWorkProvider).value?.places ?? const [];
    final place = places.where((one) => one.storeId == storeId).firstOrNull;
    final isAsked = place?.pickup != null;
    final parcels = ref.watch(ready);
    return CountScreen(
      parcels,
      hidden: math.max(0, (place?.ready ?? 0) - (parcels.value?.length ?? place?.ready ?? 0)),
      title: 'عدّ الجاهز',
      onRetry: () => ref.invalidate(ready),
      beside: (last) => TakeParcelPhoto(last.number, name: last.recipientName),
      // موعد المندوب يُختار في الشاشة التي جاء منها
      finish: (left) => left.isNotEmpty
          ? null
          : AppButton(
              isAsked ? 'ارجع إلى الجاهز' : 'اطلب المندوب',
              icon: isAsked ? null : LucideIcons.bike,
              kind: ButtonKind.gold,
              onPressed: () => backFromHandovers(context),
            ),
    );
  }
}

/// المندوب عنده، ويعدّ معه ما في الكشف. يرجع بأرقام ما لم يجده
class HandoverCountScreen extends ConsumerWidget {
  const HandoverCountScreen(this.id, {super.key});
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final handover = handoverProvider(id);
    return CountScreen(
      ref.watch(handover).whenData(_parcelsOf),
      title: 'عدّها بالكاميرا',
      onRetry: () => ref.invalidate(handover),
      finish: (left) => AppButton(
        left.isEmpty ? 'أكمل التأكيد' : 'لم أجد الباقي: ${formatNumber(left.length)}',
        kind: left.isEmpty ? ButtonKind.gold : ButtonKind.plain,
        onPressed: () => context.pop({for (final one in left) one.number}),
      ),
    );
  }

  static List<OwnParcel> _parcelsOf(OwnHandover handover) => [
    for (final item in handover.items)
      OwnParcel(
        number: item.number,
        recipientName: item.recipientName,
        areaName: item.areaName,
        codes: item.codes,
        pieces: item.pieces,
      ),
  ];
}
