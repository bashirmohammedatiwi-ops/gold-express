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
    final (:view, :today) = ref.watch(ordersViewProvider);
    final filter = (view: view, q: '', today: today);
    final scope = ref.watch(orderSelectionProvider);
    return AppScreen(
      title: 'شحناتي',
      actions: [
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        HeaderAction(LucideIcons.search, 'ابحث', () => context.push(searchPath)),
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: orderParameters(filter, scope)),
      ],
      onRefresh: () => _refresh(ref, filter, scope),
      children: [
        ChoiceChips(
          options: _views(scope == allOrders ? ref.watch(countsProvider).value : null),
          chosen: view,
          onChoose: (next) => ref.read(ordersViewProvider.notifier).choose(next, keepFilters: true),
        ),
        if (view == OwnView.delivered)
          ChoiceChips<bool>(
            options: const [(true, 'سُلّمت اليوم فقط'), (false, 'كل المسلّمة')],
            chosen: today,
            onChoose: (value) =>
                ref.read(ordersViewProvider.notifier).choose(view, keepFilters: true, today: value),
          ),
        OrderFilters(scope),
        _Found(
          filter,
          scope,
          emptyText: scope == allOrders
              ? 'لا شحنات هنا الآن'
              : 'لا شحنات في هذا القسم بهذه التصفية',
        ),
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
    final filter = (view: OwnView.running, q: _q, today: false);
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
        hint: 'اسم الزبون أو هاتفه',
        autofocus: true,
        onSearch: (q) => setState(() => _q = q),
      ),
      onRefresh: _q.isEmpty ? null : () => _refresh(ref, filter, scope),
      children: [
        OrderFilters(scope),
        if (_q.isEmpty)
          const Text('ابحث في كل الأقسام باسم الزبون أو هاتفه أو رقم الشحنة.')
        else
          _Found(
            filter,
            scope,
            emptyText: scope == allOrders
                ? 'لا شحنة بهذا الاسم أو الرقم'
                : 'لا نتائج بهذا البحث والتصفية',
          ),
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
      moreLabel: scope.sort == null ? 'عرض الأقدم' : 'عرض المزيد',
      onRetry: () => ref.invalidate(orders),
      onMore: () => ref.read(orders.notifier).more(),
      row: OrderCard.new,
    );
  }
}
