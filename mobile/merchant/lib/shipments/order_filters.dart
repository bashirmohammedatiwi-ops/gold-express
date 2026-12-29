import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'shipment_data.dart';

/// نعرض الاختيار دائماً لكي لا تُفهم نتائج البحث المصفّاة على أنها شحنات المتاجر كلها.
class OrderFilters extends ConsumerWidget {
  const OrderFilters(this.scope, {super.key});
  final OrderScope scope;

  Future<void> _choose(BuildContext context, WidgetRef ref) async {
    FocusScope.of(context).unfocus();
    final me = ref.read(nowProvider);
    final chosen = await showSheet<OrderScope>(
      context,
      title: 'تصفية الشحنات',
      child: _ChooseScope(scope, me),
    );
    if (chosen != null &&
        context.mounted &&
        ref.read(nowProvider).memberId == me.memberId) {
      ref.read(orderSelectionProvider.notifier).apply(chosen);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final stores = ref.watch(nowProvider).stores;
    final parts = [
      ?scope.province?.label,
      for (final store in stores)
        if (scope.storeId == store.id) store.name,
    ];
    return Wrap(
      spacing: 8,
      runSpacing: 6,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        AppButton(
          parts.isEmpty ? 'تصفية الشحنات' : parts.join(' · '),
          icon: LucideIcons.slidersHorizontal,
          kind: ButtonKind.plain,
          isSmall: true,
          onPressed: () => _choose(context, ref),
        ),
        if (scope != allOrders)
          AppButton(
            'ألغِ التصفية',
            kind: ButtonKind.quiet,
            isSmall: true,
            onPressed: () =>
                ref.read(orderSelectionProvider.notifier).apply(allOrders),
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

  @override
  Widget build(BuildContext context) {
    final me = widget.me;
    final provinces = me.governorates.isEmpty
        ? Governorate.values
        : me.governorates;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        if (me.stores.length > 1) ...[
          const Text('المتجر', style: Texts.strong),
          ChoiceChips<int?>(
            chosen: _storeId,
            options: [
              (null, 'كل المتاجر'),
              for (final store in me.stores) (store.id, store.name),
            ],
            wraps: true,
            onChoose: (id) => setState(() => _storeId = id),
          ),
        ],
        const Text('محافظة الزبون', style: Texts.strong),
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
        AppButton(
          'اعرض الشحنات',
          onPressed: () =>
              Navigator.pop(context, (province: _province, storeId: _storeId)),
        ),
      ],
    );
  }
}
