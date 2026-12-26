import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'order_row.dart';
import 'shipment_data.dart';

/// شحناتي: بالأقسام، أو بالبحث في كلها
class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final filter = ref.watch(ordersFilterProvider);
    final orders = ordersProvider(filter);
    final choice = ref.read(ordersFilterProvider.notifier);
    final isSearching = filter.q.isNotEmpty;
    return AppScreen(
      title: 'شحناتي',
      heading: SearchBox(
        hint: 'اسم الزبون أو هاتفه',
        query: filter.q,
        focusNode: ref.watch(ordersSearchFocusProvider),
        onSearch: choice.search,
      ),
      actions: [
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction(
            'my-shipments',
            filters: {'view': filter.view.code, if (isSearching) 'q': filter.q},
          ),
      ],
      below: HeaderChoice(
        options: _views(ref.watch(countsProvider).value),
        chosen: isSearching ? null : filter.view,
        onChoose: choice.view,
      ),
      onRefresh: () async {
        ref
          ..invalidate(countsProvider)
          ..invalidate(orders);
        await ref.read(orders.future);
      },
      children: [
        PagedRows(
          ref.watch(orders),
          emptyText: isSearching ? 'لا شحنة بهذا الاسم أو الرقم' : 'لا شحنات هنا الآن',
          onRetry: () => ref.invalidate(orders),
          onMore: () => ref.read(orders.notifier).more(),
          row: OrderRow.new,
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
