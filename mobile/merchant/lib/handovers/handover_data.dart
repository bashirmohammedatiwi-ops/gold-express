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

class HandoverPages extends AsyncNotifier<OwnHandoverPage> {
  @override
  Future<OwnHandoverPage> build() {
    ref.watch(workplaceProvider);
    return _read(null);
  }

  Future<OwnHandoverPage> _read(int? cursor) async => OwnHandoverPage.fromJson(
    await ref.read(apiProvider).get('/merchant-app/handovers', {'cursor': cursor}),
  );

  Future<void> more() async {
    final shown = await future;
    final next = await _read(shown.nextCursor);
    state = AsyncData(
      OwnHandoverPage(items: [...shown.items, ...next.items], nextCursor: next.nextCursor),
    );
  }
}

final handoversProvider = AsyncNotifierProvider.autoDispose<HandoverPages, OwnHandoverPage>(
  HandoverPages.new,
);

/// تأكيد العدد ينقل شحنات كثيرة معاً، فتتغير القوائم كلها
void refreshHandovers(WidgetRef ref) {
  ref
    ..invalidate(handoverWorkProvider)
    ..invalidate(handoverProvider)
    ..invalidate(handoversProvider);
  refreshShipments(ref);
}
