import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'order_filters.dart';
import 'order_row.dart';
import 'shipment_data.dart';

/// شحناتي بأقسامها
class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final (:view, :slice) = ref.watch(ordersViewProvider);
    final filter = (view: view, q: '', slice: slice);
    final scope = ref.watch(orderSelectionProvider);
    return AppScreen(
      key: ValueKey((filter, scope)),
      title: 'شحناتي',
      actions: [
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        HeaderAction(LucideIcons.search, 'ابحث', () => context.push(searchPath)),
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: orderParameters(filter, scope)),
      ],
      onRefresh: () => _refresh(ref, filter, scope),
      sliver: _Found(
        filter,
        scope,
        emptyText: scope == allOrders ? 'لا شحنات هنا الآن' : 'لا شحنات في هذا القسم بهذه التصفية',
      ),
      children: [
        ChoiceChips(
          options: _views(
            scope.province == null && scope.storeId == null
                ? ref.watch(countsProvider).value
                : null,
          ),
          revealSelection: true,
          chosen: view,
          onChoose: (next) => ref.read(ordersViewProvider.notifier).choose(next, keepFilters: true),
        ),
        if (view == OwnView.delivered || view == OwnView.running)
          ChoiceChips<OrderSlice?>(
            options: [
              (null, view == OwnView.delivered ? 'كل المسلّمة' : 'كل الجارية'),
              for (final option in OrderSlice.values)
                if (option.view == view) (option, option.label),
            ],
            revealSelection: true,
            chosen: slice,
            onChoose: (value) =>
                ref.read(ordersViewProvider.notifier).choose(view, keepFilters: true, slice: value),
          ),
        OrderFilters(scope),
      ],
    );
  }

  List<(OwnView, String)> _views(OwnShipmentCounts? counts) => [
    for (final view in OwnView.values)
      if (view != OwnView.unknown)
        (
          view,
          [
            view.label,
            ?switch (view) {
              OwnView.needs => counts?.needs,
              OwnView.running => counts?.running,
              OwnView.returning => counts?.returning,
              _ => null,
            },
          ].join(' '),
        ),
  ];
}

const searchPath = '/orders/search';

/// البحث في كل شحناته، أياً كان قسمها
class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key});

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    // السيرفر لا ينظر إلى القسم مع البحث
    final filter = (view: OwnView.running, q: _q, slice: null);
    final scope = ref.watch(orderSelectionProvider);
    return AppScreen(
      title: 'ابحث',
      onBack: () => context.canPop() ? context.pop() : context.go('/orders'),
      actions: [
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        if (_q.isNotEmpty && ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: orderParameters(filter, scope)),
      ],
      below: SearchBox(
        hint: 'اسم الزبون أو هاتفه أو رقم الوصل',
        autofocus: true,
        onSearch: (q) => setState(() => _q = q),
      ),
      onRefresh: _q.isEmpty ? null : () => _refresh(ref, filter, scope),
      sliver: _q.isEmpty
          ? null
          : _Found(
              filter,
              scope,
              emptyText: scope == allOrders
                  ? 'لا شحنة بهذا الاسم أو الرقم'
                  : 'لا نتائج بهذا البحث والتصفية',
            ),
      children: [
        OrderFilters(scope),
        if (_q.isEmpty)
          const Text('ابحث في كل الأقسام باسم الزبون أو هاتفه أو رقم الشحنة أو الوصل.'),
      ],
    );
  }
}

Future<void> _refresh(WidgetRef ref, OrdersFilter filter, OrderScope scope) async {
  final orders = orderPages(filter, scope);
  ref
    ..invalidate(countsProvider)
    ..invalidate(orders);
  await ref.read(orders.future);
}

class _Found extends ConsumerWidget {
  const _Found(this.filter, this.scope, {required this.emptyText});
  final OrderScope scope;
  final OrdersFilter filter;
  final String emptyText;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = orderPages(filter, scope);
    return PagedRows(
      ref.watch(orders),
      key: ValueKey((filter, scope)),
      emptyText: emptyText,
      isApart: true,
      isSliver: true,
      moreLabel: scope.sort == null ? 'عرض الأقدم' : 'عرض المزيد',
      onRetry: () => ref.invalidate(orders),
      onMore: () => ref.read(orders.notifier).more(),
      row: OrderCard.new,
    );
  }
}
