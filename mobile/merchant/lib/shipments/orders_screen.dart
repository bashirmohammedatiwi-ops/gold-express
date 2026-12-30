import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../tabs.dart';
import 'copied_phone.dart';
import 'order_filters.dart';
import 'order_row.dart';
import 'order_sections.dart';
import 'prepare_screen.dart';
import 'shipment_data.dart';

/// شحناتي بأقسامها
class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final hasHome = Section.home.isFor(now);
    final (:view, :slice) = ref.watch(ordersViewProvider);
    final filter = (view: view, q: '', slice: slice);
    final scope = ref.watch(orderSelectionProvider);
    return AppScreen(
      key: ValueKey((filter, scope)),
      title: 'شحناتي',
      onBack: hasHome ? () => context.go(Section.home.path) : null,
      // لموظف الإدخال زر الإنشاء في شريطه. صاحب الرئيسية يستعمل وسط الشريط للمسح.
      footer: [
        if (hasHome && Section.add.isFor(now) && !now.isActivating)
          AppButton(
            'شحنة جديدة',
            icon: LucideIcons.plus,
            kind: ButtonKind.gold,
            onPressed: () => context.go(Section.add.path),
          ),
      ],
      actions: [
        HeaderAction(LucideIcons.scanBarcode, 'امسح شحنة', () => context.push('/scan')),
        HeaderAction(LucideIcons.search, 'ابحث', () => context.push(searchPath)),
        if (now.can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: orderParameters(filter, scope)),
      ],
      onRefresh: () => _refresh(ref, filter, scope),
      sliver: _Found(
        filter,
        scope,
        emptyText: scope == allOrders ? 'لا شحنات هنا الآن' : 'لا شحنات في هذا القسم بهذه التصفية',
      ),
      children: [
        OrderSections(
          section: (view: view, slice: slice),
          counts: scope.province == null && scope.storeId == null
              ? ref.watch(countsProvider).value
              : null,
        ),
        OrderFilters(scope),
        if (mayPrepare(now, slice))
          AppButton(
            slice == OrderSlice.heldBack ? 'حدّد لإعادة النقل' : 'حدّد للطباعة أو التأجيل',
            icon: LucideIcons.listChecks,
            kind: ButtonKind.plain,
            onPressed: () => context.push('/orders/prepare'),
          ),
      ],
    );
  }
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

  // الهاتف المنسوخ من جهات الاتصال قد يحمل مفتاح العراق وعلامة اتجاه النص.
  // لا نحذف الشرطات من وصولات المتجر أو نقتطع أرقام الشحنة.
  void _search(String text) {
    final next = copiedPhone(text, searching: true) ?? localDigits(text);
    if (_q != next) setState(() => _q = next);
  }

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
        onSearch: _search,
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
          const AppCard(
            children: [
              Text('ابحث في كل الأقسام باسم الزبون أو هاتفه أو رقم الشحنة أو الوصل.'),
              Text(
                'يكفي جزء من الاسم أو أربعة أرقام من الهاتف. للشحنات القديمة استخدم رقم الشحنة أو الوصل.',
              ),
            ],
          )
        else
          _SearchCount(filter, scope),
      ],
    );
  }
}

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
