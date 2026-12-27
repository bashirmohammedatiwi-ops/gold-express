import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'order_row.dart';
import 'shipment_data.dart';

/// شحناتي بأقسامها
class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final view = ref.watch(ordersViewProvider);
    final filter = (view: view, q: '');
    return AppScreen(
      title: 'شحناتي',
      actions: [
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        HeaderAction(LucideIcons.search, 'ابحث', () => context.push(searchPath)),
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: {'view': view.code}),
      ],
      onRefresh: () => _refresh(ref, filter),
      children: [
        ChoiceChips(
          options: _views(ref.watch(countsProvider).value),
          chosen: view,
          onChoose: ref.read(ordersViewProvider.notifier).choose,
        ),
        _Found(filter, emptyText: 'لا شحنات هنا الآن'),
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
    final filter = (view: OwnView.running, q: _q);
    return AppScreen(
      title: 'ابحث',
      onBack: () => context.canPop() ? context.pop() : context.go('/orders'),
      actions: [
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        if (_q.isNotEmpty && ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: {'view': filter.view.code, 'q': _q}),
      ],
      below: SearchBox(
        hint: 'اسم الزبون أو هاتفه',
        autofocus: true,
        onSearch: (q) => setState(() => _q = q),
      ),
      onRefresh: _q.isEmpty ? null : () => _refresh(ref, filter),
      children: [
        if (_q.isEmpty)
          const Text('اكتب اسم الزبون، أو هاتفه، أو رقم الشحنة.')
        else
          _Found(filter, key: ValueKey(_q), emptyText: 'لا شحنة بهذا الاسم أو الرقم'),
      ],
    );
  }
}

Future<void> _refresh(WidgetRef ref, OrdersFilter filter) async {
  ref
    ..invalidate(countsProvider)
    ..invalidate(ordersProvider(filter));
  await ref.read(ordersProvider(filter).future);
}

class _Found extends ConsumerWidget {
  const _Found(this.filter, {super.key, required this.emptyText});
  final OrdersFilter filter;
  final String emptyText;

  @override
  Widget build(BuildContext context, WidgetRef ref) => PagedRows(
    ref.watch(ordersProvider(filter)),
    emptyText: emptyText,
    isApart: true,
    onRetry: () => ref.invalidate(ordersProvider(filter)),
    onMore: () => ref.read(ordersProvider(filter).notifier).more(),
    row: OrderCard.new,
  );
}
