import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'order_row.dart';
import 'shipment_data.dart';

/// شحناتي: بالأقسام، أو بالبحث في كلها
class OrdersScreen extends ConsumerStatefulWidget {
  const OrdersScreen({super.key});

  @override
  ConsumerState<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends ConsumerState<OrdersScreen> with Submitting {
  @override
  Widget build(BuildContext context) {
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
        Loaded(
          ref.watch(orders),
          onRetry: () => ref.invalidate(orders),
          builder: (page) => page.items.isEmpty
              ? AppCard(
                  children: [
                    Text(isSearching ? 'لا شحنة بهذا الاسم أو الرقم' : 'لا شحنات هنا الآن'),
                  ],
                )
              : AppCard.rows([for (final shipment in page.items) OrderRow(shipment)]),
        ),
        ?failureNotice,
        if (ref.watch(orders).value?.nextCursor != null)
          AppButton(
            'عرض الأقدم',
            kind: ButtonKind.quiet,
            isBusy: isBusy,
            onPressed: () => submit(ref.read(orders.notifier).more),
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
