import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';

/// ما تعرضه القائمة. مع البحث لا يُنظر إلى القسم
typedef OrdersFilter = ({OwnView view, String q});

class OrdersFilterChoice extends Notifier<OrdersFilter> {
  @override
  OrdersFilter build() {
    ref.watch(workplaceProvider);
    return (view: OwnView.running, q: '');
  }

  void view(OwnView view) => state = (view: view, q: '');
  void search(String q) => state = (view: state.view, q: q);
}

final ordersFilterProvider = NotifierProvider<OrdersFilterChoice, OrdersFilter>(
  OrdersFilterChoice.new,
);

/// خانة بحث القائمة، لتفتحها الرئيسية جاهزة للكتابة
final ordersSearchFocusProvider = Provider<FocusNode>((ref) {
  final node = FocusNode();
  ref.onDispose(node.dispose);
  return node;
});

class OrdersPages extends AsyncNotifier<OwnShipmentPage> {
  OrdersPages(this.filter);
  final OrdersFilter filter;

  @override
  Future<OwnShipmentPage> build() {
    ref
      ..watch(workplaceProvider)
      ..refreshWhileShown();
    return _read(null);
  }

  Future<OwnShipmentPage> _read(int? cursor) async => OwnShipmentPage.fromJson(
    await ref.read(apiProvider).get('/merchant-app/shipments', {
      'view': filter.view.code,
      'q': filter.q.isEmpty ? null : filter.q,
      'cursor': cursor,
    }),
  );

  Future<void> more() async {
    final shown = await future;
    final next = await _read(shown.nextCursor);
    state = AsyncData(
      OwnShipmentPage(items: [...shown.items, ...next.items], nextCursor: next.nextCursor),
    );
  }
}

final ordersProvider = AsyncNotifierProvider.autoDispose
    .family<OrdersPages, OwnShipmentPage, OrdersFilter>(OrdersPages.new);

final countsProvider = FutureProvider.autoDispose<OwnShipmentCounts>((ref) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnShipmentCounts.fromJson(
    await ref.read(apiProvider).get('/merchant-app/shipment-counts'),
  );
});

final shipmentProvider = FutureProvider.autoDispose.family<OwnShipment, String>((
  ref,
  number,
) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnShipment.fromJson(await ref.read(apiProvider).get('/merchant-app/shipments/$number'));
});

/// مبالغ تنتظر رده. قد يكون المندوب واقفاً عند الزبون، فتتجدد أسرع من غيرها
final amountAsksProvider = FutureProvider.autoDispose<List<OwnAmountAsk>>((ref) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown(every: const Duration(seconds: 20));
  final asks = await ref.read(apiProvider).getList('/merchant-app/amounts');
  return asks.map(OwnAmountAsk.fromJson).toList();
});

/// كل المناطق المفتوحة. نادراً ما تتغير، فتُقرأ مرة
final areasProvider = FutureProvider<List<OwnArea>>((ref) async {
  ref.watch(workplaceProvider);
  final areas = await ref.read(apiProvider).getList('/merchant-app/areas');
  return areas.map(OwnArea.fromJson).toList();
});

/// أجرة التوصيل قبل الحفظ، لمن يراها
final quoteProvider = FutureProvider.autoDispose.family<int, ({int? storeId, int areaId})>((
  ref,
  place,
) async {
  final quote = await ref.read(apiProvider).post('/merchant-app/quote', {
    'storeId': place.storeId,
    'areaId': place.areaId,
  });
  return OwnQuote.fromJson(quote).fee;
});

/// بعد إنشاء شحنة أو تغييرها أو إلغائها
void refreshShipments(WidgetRef ref) => ref
  ..invalidate(ordersProvider)
  ..invalidate(countsProvider)
  ..invalidate(amountAsksProvider)
  ..invalidate(shipmentProvider);
