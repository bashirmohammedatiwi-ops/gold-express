import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../printing/print_screen.dart';
import '../session/me.dart';
import '../shipments/order_row.dart';
import '../shipments/pay_lines.dart';
import '../shipments/prepare_screen.dart';
import '../shipments/shipment_data.dart';
import 'handover_data.dart';

/// أرقام ما لم يُطبع في هذا المكان، بقدر ما يسعه ملف واحد
Future<List<String>> unprintedAt(WidgetRef ref, OwnPickupPlace place) async {
  final api = ref.read(apiProvider);
  final numbers = <String>[];
  int? cursor;
  do {
    final page = Paged.fromJson(
      await api.get('/merchant-app/shipments', {
        ...orderParameters(
          (view: OwnView.running, q: '', slice: OrderSlice.unprinted),
          (province: null, storeId: place.storeId, sort: null, descending: false),
        ),
        'cursor': cursor,
      }),
      OwnShipmentRow.fromJson,
    );
    numbers.addAll([
      for (final one in page.items)
        // ما بلا متجر لا يُصفّى في السيرفر، فلا يدخل ملصق متجر في ملف غيره
        if (one.storeName == place.storeName) one.number,
    ]);
    cursor = page.nextCursor;
  } while (cursor != null && numbers.length < mostLabels);
  return numbers.take(mostLabels).toList();
}

/// الطلبات التي يأخذها المندوب من هذا المكان، أو التي أبقاها صاحبها عنده
class HandOrders extends ConsumerStatefulWidget {
  const HandOrders(
    this.place, {
    super.key,
    required this.slice,
    required this.count,
    required this.filtersStore,
  });
  final OwnPickupPlace place;
  final OrderSlice slice;
  final int count;

  /// للتاجر أكثر من مكان، فالقائمة لهذا وحده
  final bool filtersStore;

  @override
  ConsumerState<HandOrders> createState() => _HandOrdersState();
}

class _HandOrdersState extends ConsumerState<HandOrders> with Submitting {
  bool get _areHeld => widget.slice == OrderSlice.heldBack;

  OrderScope get _scope => (
    province: null,
    storeId: widget.filtersStore ? widget.place.storeId : null,
    sort: null,
    descending: false,
  );

  Future<void> _hold(OwnShipmentRow order) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/hold-back', {
        'numbers': [order.number],
        'isHeldBack': !_areHeld,
      }),
    );
    if (!mounted) return;
    refreshHandovers(ref);
    showToast(
      context,
      !isDone
          ? failure?.message ?? ''
          : _areHeld
          ? 'رجع إلى طلبات المندوب'
          : 'أبقيته عندك، فلا يأخذه المندوب',
    );
  }

  void _chooseSome() {
    ref.read(orderSelectionProvider.notifier).apply(_scope);
    ref
        .read(ordersViewProvider.notifier)
        .choose(OwnView.running, keepFilters: true, slice: widget.slice);
    context.push('/orders/prepare');
  }

  @override
  Widget build(BuildContext context) {
    if (widget.count == 0) return const SizedBox.shrink();
    final now = ref.watch(nowProvider);
    final pages = orderPages((view: OwnView.running, q: '', slice: widget.slice), _scope);
    final count = formatNumber(widget.count);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Row(
          children: [
            Expanded(
              child: SectionTitle(
                _areHeld ? 'أبقيتها عندك ($count)' : 'الطلبات التي يأخذها ($count)',
              ),
            ),
            if (widget.count > 1 && mayPrepare(now, widget.slice))
              AppButton('اختر منها', kind: ButtonKind.quiet, isSmall: true, onPressed: _chooseSome),
          ],
        ),
        PagedRows(
          ref
              .watch(pages)
              .whenData(
                (page) => Paged([
                  for (final one in page.items)
                    if (!widget.filtersStore || one.storeName == widget.place.storeName) one,
                ], page.nextCursor),
              ),
          emptyText: 'لا طلبات هنا الآن',
          onRetry: () => ref.invalidate(pages),
          onMore: () => ref.read(pages.notifier).more(),
          row: (order) => _Row(
            order,
            showsAmount: now.seesAmounts,
            action: _areHeld ? 'أعده للمندوب' : 'أبقه عندي',
            onAction: isBusy ? null : () => _hold(order),
          ),
        ),
      ],
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.order, {required this.showsAmount, required this.action, required this.onAction});
  final OwnShipmentRow order;
  final bool showsAmount;
  final String action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Row(
      spacing: 8,
      children: [
        Expanded(
          child: MergeSemantics(
            child: Semantics(
              button: true,
              child: InkWell(
                onTap: () => context.push('/orders/${order.number}'),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        order.recipientName ?? formatPhone(order.recipientPhone),
                        style: Texts.strong,
                      ),
                      Text(
                        placeText(order.governorate, order.areaName),
                        style: Texts.small.copyWith(color: palette.muted),
                      ),
                      Wrap(
                        spacing: 10,
                        children: [
                          Text(
                            order.isPrinted ? 'مطبوع' : 'بلا ملصق',
                            style: Texts.small.copyWith(
                              color: order.isPrinted ? palette.good : palette.goldText,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          if (showsAmount)
                            Text(
                              priceText(order.codAmount),
                              style: Texts.small.copyWith(fontWeight: FontWeight.w700),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
        AppButton(action, kind: ButtonKind.plain, isSmall: true, onPressed: onAction),
      ],
    );
  }
}
