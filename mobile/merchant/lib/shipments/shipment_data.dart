import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';
import '../store/kept_reads.dart';
import '../store/phone_store.dart';

/// ما تعرضه القائمة. مع البحث لا يُنظر إلى القسم
typedef OrdersFilter = ({OwnView view, String q, OrderSlice? slice});
typedef OrderSection = ({OwnView view, OrderSlice? slice});

/// أعداد الرئيسية من نفس شروط القائمة والتصدير. البحث لا يقيّده مكان الشحنة.
enum OrderSlice {
  yours('عندك', OwnPlace.yours),
  going('يأخذها المندوب', OwnPlace.yours, OwnMark.going),
  unprinted('بلا ملصق', OwnPlace.yours, OwnMark.unprinted),
  heldBack('أبقيتها عندك', OwnPlace.yours, OwnMark.heldBack),
  company('عند الشركة', OwnPlace.company),
  courier('مع المندوب', OwnPlace.courier),
  today('وصلت اليوم', OwnPlace.arrived, OwnMark.today),
  arrived('كل ما وصل', OwnPlace.arrived),
  back('راجعة', OwnPlace.back),
  ended('انتهت بلا توصيل', OwnPlace.ended);

  const OrderSlice(this.label, this.place, [this.mark]);
  final String label;
  final OwnPlace place;
  final OwnMark? mark;

  OwnView get view => switch (place) {
    OwnPlace.arrived => OwnView.delivered,
    OwnPlace.back => OwnView.returning,
    OwnPlace.ended => OwnView.ended,
    _ => OwnView.running,
  };

  /// القسم الذي يعنيه الرابط أو الإشعار. null لما يجمع أكثر من مكان
  static OrderSlice? of(OwnView view) => switch (view) {
    OwnView.delivered => arrived,
    OwnView.returning => back,
    OwnView.ended => ended,
    _ => null,
  };
}

/// القسم المفتوح من «الطلبات». يبدأ بما عنده، لأنه ما تحركه يده
class OrdersView extends Notifier<OrderSection> {
  @override
  OrderSection build() {
    ref.watch(workplaceProvider);
    return (view: OwnView.running, slice: OrderSlice.yours);
  }

  void choose(OwnView view, {bool keepFilters = false, OrderSlice? slice}) {
    // النقر على عدد في الرئيسية يفتح كل ما يعدّه، حتى بعد استعمال مرشحات الطلبات.
    if (!keepFilters) ref.invalidate(orderSelectionProvider);
    state = (view: view, slice: slice?.view == view ? slice : OrderSlice.of(view));
  }
}

final ordersViewProvider = NotifierProvider<OrdersView, OrderSection>(OrdersView.new);

typedef OrderScope = ({Governorate? province, int? storeId, OwnOrderSort? sort, bool descending});
const OrderScope allOrders = (province: null, storeId: null, sort: null, descending: false);

/// يبقى الاختيار بين قائمة شحناتي وبحثها، ولا يغيّر ما تعدّه الرئيسية أو تعرضه المساعدة.
class OrderSelection extends Notifier<OrderScope> {
  @override
  OrderScope build() {
    ref.watch(workplaceProvider);
    return allOrders;
  }

  void apply(OrderScope scope) => state = scope;
}

final orderSelectionProvider = NotifierProvider.autoDispose<OrderSelection, OrderScope>(
  OrderSelection.new,
);

Map<String, Object> orderParameters(OrdersFilter filter, OrderScope scope) => {
  'view': filter.view.code,
  if (filter.q.isNotEmpty) 'q': filter.q,
  if (filter.slice case final slice? when filter.q.isEmpty && filter.view == slice.view) ...{
    'place': slice.place.code,
    if (slice.mark case final mark?) 'mark': mark.code,
  },
  if (scope.sort case final sort?) ...{
    'sort': sort.code,
    'order': scope.descending ? 'desc' : 'asc',
  },
  if (scope.province case final province?) 'governorate': province.code,
  'storeId': ?scope.storeId,
};

class OrdersPages extends PagedNotifier<OwnShipmentRow> {
  OrdersPages(this.filter, {this.scope = allOrders});
  final OrdersFilter filter;
  final OrderScope scope;

  @override
  Future<Paged<OwnShipmentRow>> build() {
    ref
      ..watch(workplaceProvider)
      ..refreshWhileShown();
    return super.build();
  }

  @override
  Future<Paged<OwnShipmentRow>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/shipments', {
      ...orderParameters(filter, scope),
      'cursor': cursor,
    }),
    OwnShipmentRow.fromJson,
  );
}

final ordersProvider = AsyncNotifierProvider.autoDispose
    .family<OrdersPages, Paged<OwnShipmentRow>, OrdersFilter>(OrdersPages.new);

final _filteredOrders = AsyncNotifierProvider.autoDispose
    .family<OrdersPages, Paged<OwnShipmentRow>, (OrdersFilter, OrderScope)>(
      (pair) => OrdersPages(pair.$1, scope: pair.$2),
    );

AsyncNotifierProvider<OrdersPages, Paged<OwnShipmentRow>> orderPages(
  OrdersFilter filter,
  OrderScope scope,
) => scope == allOrders ? ordersProvider(filter) : _filteredOrders((filter, scope));

final countsProvider = FutureProvider.autoDispose<OwnShipmentCounts>((ref) async {
  final memberId = ref.watch(workplaceProvider);
  final store = ref.read(phoneStoreProvider);
  ref.refreshWhileShown();
  final counts = await ref.read(apiProvider).get('/merchant-app/shipment-counts');
  unawaited(
    store.keep(KeptList.counts, memberId, counts).then((_) {
      if (ref.mounted) ref.invalidate(lastCountsProvider);
    }),
  );
  return OwnShipmentCounts.fromJson(counts);
});

/// آخر أعداد وصلت هذا الهاتف ومتى، لمن فتحه والإنترنت مقطوع. لا تُعرض بلا وقتها
final lastCountsProvider = FutureProvider.autoDispose<Kept<OwnShipmentCounts>?>((ref) {
  ref.watch(workplaceProvider);
  return ref
      .read(phoneStoreProvider)
      .read(KeptList.counts, (json) => OwnShipmentCounts.fromJson(json! as Json));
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
final areasProvider = FutureProvider<List<OwnArea>>(
  (ref) => ref.listOrKept(KeptList.areas, '/merchant-app/areas', OwnArea.fromJson),
);

/// أجور متاجره في الهاتف. لا تتغير إلا بقرار من الإدارة، فتُقرأ مرة في اليوم.
/// ومن له متاجر كثيرة تُحفظ أجور أولها فقط، فلا يثقل فتح التطبيق
final keptFeesProvider = FutureProvider<Kept<List<OwnFees>>?>((ref) async {
  const stores = 5;
  final memberId = ref.watch(workplaceProvider);
  final store = ref.read(phoneStoreProvider);
  Future<Kept<List<OwnFees>>?> inPhone() => store.read(
    KeptList.fees,
    (json) => [for (final one in json! as List) OwnFees.fromJson(one as Json)],
  );
  final kept = await inPhone();
  if (!ref.watch(serverAnsweredProvider)) return kept;
  if (kept != null && DateTime.now().difference(kept.readAt) < const Duration(days: 1)) return kept;
  final now = ref.read(meProvider).value?.current;
  if (now == null) return null;
  try {
    final fees = [
      for (final id in now.stores.isEmpty ? [null] : now.stores.take(stores).map((one) => one.id))
        await ref.read(apiProvider).get('/merchant-app/fees', {'storeId': id}),
    ];
    await store.keep(KeptList.fees, memberId, fees);
    return await inPhone();
  } on ApiFailure {
    return kept;
  }
});

/// الأجرة، ومتى عرفناها إذا كانت من الهاتف
typedef Quote = ({int fee, String? since});

/// أجرة التوصيل قبل الحفظ، لمن يراها. السيرفر يحسبها من جديد حين يصل الطلب
final quoteProvider = FutureProvider.autoDispose.family<Quote, ({int? storeId, int areaId})>(
  (ref, place) => ref.freshOrKept(
    () async {
      final quote = await ref.read(apiProvider).post('/merchant-app/quote', {
        'storeId': place.storeId,
        'areaId': place.areaId,
      });
      return (fee: OwnQuote.fromJson(quote).fee, since: null);
    },
    () async {
      final kept = await ref.read(keptFeesProvider.future);
      final store = kept?.content.where((one) => one.storeId == place.storeId).firstOrNull;
      final group = store?.groups.where((one) => one.areaIds.contains(place.areaId)).firstOrNull;
      return group == null ? null : (fee: group.fee, since: kept!.since);
    },
  ),
);

/// تتبع الوجهة والمتجر وهو يكتب، ولا يُسأل السيرفر عنها لمن لا يراها
int? watchFee(WidgetRef ref, {required int? storeId, required OwnArea? area}) {
  if (area == null || !ref.watch(nowProvider).can(MemberPower.feeRead)) return null;
  final quote = ref.watch(quoteProvider((storeId: storeId, areaId: area.id)));
  return quote is AsyncData<Quote> ? quote.value.fee : null;
}

/// بعد إنشاء شحنة أو تغييرها أو إلغائها
void refreshShipments(WidgetRef ref) => ref
  ..invalidate(ordersProvider)
  ..invalidate(_filteredOrders)
  ..invalidate(countsProvider)
  ..invalidate(amountAsksProvider)
  ..invalidate(shipmentProvider);
