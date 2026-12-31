import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'shipment_data.dart';

const _sortLabels = {
  OwnOrderSort.reference: 'رقم الوصل',
  OwnOrderSort.area: 'المنطقة',
  OwnOrderSort.governorate: 'المحافظة',
  OwnOrderSort.codAmount: 'المبلغ',
  OwnOrderSort.createdAt: 'تاريخ الإضافة',
};

/// نعرض الاختيار دائماً لكي لا تُفهم نتائج البحث المصفّاة على أنها شحنات المتاجر كلها.
class OrderFilters extends ConsumerWidget {
  const OrderFilters(this.scope, {super.key, this.prepares = false, this.before = const []});
  final OrderScope scope;

  /// القائمة مما عنده، فيختار منها عدة ليطبعها أو يبقيها
  final bool prepares;

  /// ما يضيّق القسم المفتوح، مع التصفية في أسطرها فلا تنزل القائمة
  final List<Widget> before;

  Future<void> _choose(BuildContext context, WidgetRef ref) async {
    FocusScope.of(context).unfocus();
    final me = ref.read(nowProvider);
    final chosen = await showSheet<OrderScope>(
      context,
      title: 'صفِّ الطلبات',
      child: _ChooseScope(scope, me),
    );
    if (chosen != null && context.mounted && ref.read(nowProvider).memberId == me.memberId) {
      ref.read(orderSelectionProvider.notifier).apply(chosen);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final stores = ref.watch(nowProvider).stores;
    final parts = [
      ?scope.province?.label,
      ?_sortLabels[scope.sort],
      for (final store in stores)
        if (scope.storeId == store.id) store.name,
    ];
    return Wrap(
      spacing: 8,
      runSpacing: 6,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        ...before,
        AppButton(
          parts.isEmpty ? 'صفِّ' : parts.join(' · '),
          icon: LucideIcons.slidersHorizontal,
          kind: ButtonKind.plain,
          isSmall: true,
          onPressed: () => _choose(context, ref),
        ),
        if (prepares)
          AppButton(
            'اختر عدة',
            icon: LucideIcons.listChecks,
            kind: ButtonKind.plain,
            isSmall: true,
            onPressed: () => context.push('/orders/prepare'),
          ),
        if (scope.sort != null)
          IconButton(
            tooltip: 'اعكس الترتيب',
            icon: Icon(scope.descending ? LucideIcons.arrowDown : LucideIcons.arrowUp),
            style: IconButton.styleFrom(
              minimumSize: const Size(48, 48),
              backgroundColor: context.palette.tint,
              foregroundColor: context.palette.link,
              shape: const RoundedRectangleBorder(borderRadius: Shape.control),
            ),
            onPressed: () => ref.read(orderSelectionProvider.notifier).apply((
              province: scope.province,
              storeId: scope.storeId,
              sort: scope.sort,
              descending: !scope.descending,
            )),
          ),
        if (scope != allOrders)
          AppButton(
            'ألغِ التصفية',
            kind: ButtonKind.quiet,
            isSmall: true,
            onPressed: () => ref.read(orderSelectionProvider.notifier).apply(allOrders),
          ),
      ],
    );
  }
}

class _ChooseScope extends StatefulWidget {
  const _ChooseScope(this.initial, this.me);
  final OrderScope initial;
  final MemberNow me;

  @override
  State<_ChooseScope> createState() => _ChooseScopeState();
}

class _ChooseScopeState extends State<_ChooseScope> {
  late Governorate? _province = widget.initial.province;
  late int? _storeId = widget.initial.storeId;
  late OwnOrderSort? _sort = widget.initial.sort;
  late bool _descending = widget.initial.descending;

  @override
  Widget build(BuildContext context) {
    final me = widget.me;
    final provinces = me.governorates.isEmpty ? Governorate.values : me.governorates;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        if (me.stores.length > 1) ...[
          const SectionTitle('المتجر'),
          ChoiceChips<int?>(
            chosen: _storeId,
            options: [(null, 'كل المتاجر'), for (final store in me.stores) (store.id, store.name)],
            wraps: true,
            onChoose: (id) => setState(() => _storeId = id),
          ),
        ],
        const SectionTitle('محافظة الزبون'),
        ChoiceChips<Governorate?>(
          chosen: _province,
          options: [
            (null, 'كل المحافظات'),
            for (final province in provinces)
              if (province != Governorate.unknown) (province, province.label),
          ],
          wraps: true,
          onChoose: (province) => setState(() => _province = province),
        ),
        const SectionTitle('الترتيب'),
        ChoiceChips<OwnOrderSort?>(
          chosen: _sort,
          options: [
            (null, 'الترتيب الافتراضي'),
            for (final entry in _sortLabels.entries) (entry.key, entry.value),
          ],
          wraps: true,
          onChoose: (sort) => setState(() {
            _sort = sort;
            _descending = sort == OwnOrderSort.createdAt;
          }),
        ),
        if (_sort != null)
          ChoiceChips<bool>(
            chosen: _descending,
            options: switch (_sort) {
              OwnOrderSort.createdAt => const [(false, 'الأقدم أولاً'), (true, 'الأحدث أولاً')],
              OwnOrderSort.codAmount => const [(false, 'الأقل أولاً'), (true, 'الأعلى أولاً')],
              _ => const [(false, 'تصاعدياً'), (true, 'تنازلياً')],
            },
            wraps: true,
            onChoose: (descending) => setState(() => _descending = descending),
          ),
        AppButton(
          'اعرض الطلبات',
          onPressed: () => Navigator.pop(context, (
            province: _province,
            storeId: _storeId,
            sort: _sort,
            descending: _descending,
          )),
        ),
      ],
    );
  }
}
