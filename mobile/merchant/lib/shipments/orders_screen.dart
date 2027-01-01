import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../tabs.dart';
import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import 'copied_phone.dart';
import 'kept_line.dart';
import 'kept_shipments.dart';
import 'order_filters.dart';
import 'order_row.dart';
import 'order_sections.dart';
import 'prepare_screen.dart';
import 'shipment_data.dart';

/// الطلبات بأماكنها. الكتابة في البحث تجد الطلب أينما كان
class OrdersScreen extends ConsumerStatefulWidget {
  const OrdersScreen({super.key});

  @override
  ConsumerState<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends ConsumerState<OrdersScreen> {
  String _q = '';

  // الهاتف المنسوخ من جهات الاتصال قد يحمل مفتاح العراق وعلامة اتجاه النص.
  // لا نحذف الشرطات من وصولات المتجر أو نقتطع أرقام الطلب.
  void _search(String text) {
    final next = copiedPhone(text, searching: true) ?? localDigits(text);
    if (_q != next) setState(() => _q = next);
  }

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(nowProvider);
    final (:view, :slice) = ref.watch(ordersViewProvider);
    final scope = ref.watch(orderSelectionProvider);
    final isSearching = _q.isNotEmpty;
    // فتح قسم من الرئيسية أو من إشعار يُنهي بحثاً نسيه مفتوحاً
    ref.listen(ordersViewProvider, (_, _) => _search(''));
    // السيرفر لا ينظر إلى القسم مع البحث
    final filter = (view: view, q: _q, slice: isSearching ? null : slice);
    final isAll = scope == allOrders;
    return AppScreen(
      title: 'الطلبات',
      onBack: context.canPop() ? () => context.pop() : null,
      actions: [
        if (now.can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: orderParameters(filter, scope)),
        HeaderAction(LucideIcons.scanBarcode, 'امسح ملصقاً', () => context.push('/scan')),
      ],
      below: SearchBox(hint: 'اسم الزبون أو هاتفه أو رقم الوصل', query: _q, onSearch: _search),
      onRefresh: () => _refresh(ref, filter, scope),
      footer: [if (!isSearching && slice == OrderSlice.yours) ?_toHand(now)],
      footerWhileTyping: const [],
      sliver: _Found(
        filter,
        scope,
        key: ValueKey((filter, scope)),
        emptyText: isSearching
            ? isAll
                  ? 'لا طلب بهذا الاسم أو الرقم'
                  : 'لا نتائج بهذا البحث والتصفية'
            : isAll
            ? _emptyAt(view, slice)
            : 'لا طلبات هنا بهذه التصفية',
      ),
      children: [
        if (isSearching) ...[
          _SearchCount(filter, scope),
          OrderFilters(scope),
        ] else ...[
          ?staleNotice(
            ref.watch(countsProvider),
            onRetry: () => _refresh(ref, filter, scope).ignore(),
          ),
          if (slice == OrderSlice.yours && ref.watch(keptHereProvider).isNotEmpty) const KeptLine(),
          OrderSections(
            section: (view: view, slice: slice),
            counts: scope.province == null && scope.storeId == null
                ? ref.watch(countsProvider).value
                : null,
            scope: scope,
            prepares: mayPrepare(now, slice),
          ),
        ],
      ],
    );
  }

  /// ما عنده ينتظر خطوة واحدة، ومكانها «للمندوب»
  Widget? _toHand(MemberNow now) {
    if (!Section.hand.isFor(now)) return null;
    final work = ref.watch(handoverWorkProvider).value;
    final places = [
      for (final place in work?.places ?? const <OwnPickupPlace>[])
        if (place.ready > 0) place,
    ];
    if (work == null || places.isEmpty) return null;
    // المندوب واقف عنده، فتأكيد العدد قبل تجهيز غيره
    final counted = places.where((place) => countsAt(work, place).isNotEmpty).firstOrNull;
    if (counted != null) {
      return AppButton(
        'أكّد العدد وسلّم',
        icon: LucideIcons.check,
        kind: ButtonKind.gold,
        onPressed: () => context.go(handPath(counted.storeId)),
      );
    }
    final waiting = places.where((place) => place.pickup == null).firstOrNull;
    return AppButton(
      waiting == null ? 'افتح موعد المندوب' : 'جهّزها للمندوب',
      icon: LucideIcons.bike,
      kind: ButtonKind.gold,
      onPressed: () => context.go(handPath((waiting ?? places.first).storeId)),
    );
  }
}

String _emptyAt(OwnView view, OrderSlice? slice) => switch (slice) {
  OrderSlice.yours || OrderSlice.going => 'لا شيء عندك الآن. كل طلباتك خرجت.',
  OrderSlice.unprinted => 'كل ملصقاتك مطبوعة.',
  OrderSlice.heldBack => 'لم تُبقِ طلباً عندك.',
  OrderSlice.company => 'لا طلب لك عندنا الآن.',
  OrderSlice.courier => 'لا طلب لك مع المندوبين الآن.',
  OrderSlice.today => 'لم يصل طلب اليوم بعد.',
  OrderSlice.arrived => 'لم يصل طلب بعد.',
  OrderSlice.back => 'لا شيء راجع إليك.',
  OrderSlice.ended => 'لا طلب انتهى بلا توصيل.',
  null => view == OwnView.needs ? 'لا طلب ينتظر جوابك.' : 'لا طلب في الطريق.',
};

/// عدد الصفوف التي وصلت فعلاً لا إجماليًا مفترضًا من الصفحة الأولى.
class _SearchCount extends ConsumerWidget {
  const _SearchCount(this.filter, this.scope);
  final OrdersFilter filter;
  final OrderScope scope;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final result = ref.watch(orderPages(filter, scope));
    final page = result.value;
    if (page == null || page.items.isEmpty || result.hasError) return const SizedBox.shrink();
    final count = formatNumber(page.items.length);
    return Semantics(
      liveRegion: true,
      child: Text(
        page.nextCursor == null ? 'نتائج البحث: $count' : 'المعروض: $count · توجد نتائج أخرى',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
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
  const _Found(this.filter, this.scope, {super.key, required this.emptyText});
  final OrderScope scope;
  final OrdersFilter filter;
  final String emptyText;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final orders = orderPages(filter, scope);
    return PagedRows(
      ref.watch(orders),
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
