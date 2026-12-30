import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';
import '../shipments/shipment_data.dart';

/// المندوب قد يكون واقفاً عنده الآن، فتتجدد أسرع من غيرها
const _soon = Duration(seconds: 20);

/// ما ينتظر من يجهّز ويسلّم: شحنات جاهزة، ومندوب يعدّ، ورواجع
final handoverWorkProvider = FutureProvider.autoDispose<OwnHandoverWork>((ref) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown(every: _soon);
  return OwnHandoverWork.fromJson(await ref.read(apiProvider).get('/merchant-app/handover-work'));
});

final handoverProvider = FutureProvider.autoDispose.family<OwnHandover, int>((ref, id) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown(every: _soon);
  return OwnHandover.fromJson(await ref.read(apiProvider).get('/merchant-app/handovers/$id'));
});

class HandoverPages extends PagedNotifier<OwnHandoverRow> {
  @override
  Future<Paged<OwnHandoverRow>> build() {
    ref.watch(workplaceProvider);
    return super.build();
  }

  @override
  Future<Paged<OwnHandoverRow>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/handovers', {'cursor': cursor}),
    OwnHandoverRow.fromJson,
  );
}

final handoversProvider = AsyncNotifierProvider.autoDispose<HandoverPages, Paged<OwnHandoverRow>>(
  HandoverPages.new,
);

/// شحنة جديدة غير مطبوعة قد تخرج متجرها بأكمله من «جاهز للنقل».
void refreshReadyShipments(WidgetRef ref) {
  ref.invalidate(handoverWorkProvider);
  refreshShipments(ref);
}

/// تأكيد العدد ينقل شحنات كثيرة معاً، فتتغير القوائم كلها
void refreshHandovers(WidgetRef ref) {
  ref
    ..invalidate(handoverProvider)
    ..invalidate(handoversProvider);
  refreshReadyShipments(ref);
}
