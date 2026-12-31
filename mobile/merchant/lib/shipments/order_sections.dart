import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'order_filters.dart';
import 'shipment_data.dart';

/// أماكن الطلبات بأعدادها، كلها ظاهرة معاً. وتحتها ما يضيّق المكان المفتوح
class OrderSections extends ConsumerWidget {
  const OrderSections({
    super.key,
    required this.section,
    required this.counts,
    required this.scope,
    required this.prepares,
  });
  final OrderSection section;

  /// غائبة مع التصفية، فأعداد كل الطلبات لا تصف ما في القائمة
  final OwnShipmentCounts? counts;
  final OrderScope scope;
  final bool prepares;

  /// «وصل» يعدّ اليوم وحده، فعدد كل ما وصل منذ البداية لا يقول شيئاً
  static const _places = [
    (OrderSlice.yours, 'عندك'),
    (OrderSlice.company, 'عند الشركة'),
    (OrderSlice.courier, 'مع المندوب'),
    (OrderSlice.today, 'وصلت اليوم'),
    (OrderSlice.back, 'راجعة'),
  ];

  int? _count(OrderSlice slice) => switch (slice) {
    OrderSlice.yours => counts?.yours,
    OrderSlice.unprinted => counts?.unprinted,
    OrderSlice.heldBack => counts?.heldBack,
    OrderSlice.company => counts?.company,
    OrderSlice.courier => counts?.courier,
    OrderSlice.today => counts?.deliveredToday,
    OrderSlice.back => counts?.returning,
    _ => null,
  };

  void _choose(WidgetRef ref, OwnView view, [OrderSlice? slice]) =>
      ref.read(ordersViewProvider.notifier).choose(view, keepFilters: true, slice: slice);

  bool _isAt(OrderSlice slice) =>
      section.slice?.place == slice.place ||
      // ما انتهى بلا توصيل يُفتح من «راجعة»
      slice == OrderSlice.back && section.slice == OrderSlice.ended;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isLarge = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final places = [
      for (final (slice, name) in _places)
        _PlaceButton(
          name,
          count: _count(slice),
          isChosen: _isAt(slice),
          onTap: () => _choose(ref, slice.view, slice),
        ),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        if (isLarge) ...[_row(places.take(3)), _row(places.skip(3))] else _row(places),
        Text(_sentence, style: Texts.body.copyWith(color: context.palette.muted)),
        OrderFilters(scope, prepares: prepares, before: _narrower(ref)),
      ],
    );
  }

  Widget _row(Iterable<Widget> places) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 6,
      children: [for (final place in places) Expanded(child: place)],
    ),
  );

  List<Widget> _narrower(WidgetRef ref) {
    final (:view, :slice) = section;
    Widget toggle(OrderSlice mark) => _Narrow(
      [mark.label, ?_countText(mark)].join(' '),
      isChosen: slice == mark,
      onTap: () => slice == mark
          ? _choose(ref, OwnView.running, OrderSlice.yours)
          : _choose(ref, mark.view, mark),
    );
    Widget one(OrderSlice slice, String label) => _Narrow(
      label,
      isChosen: section.slice == slice,
      onTap: () => _choose(ref, slice.view, slice),
    );
    return [
      if ((counts?.needs ?? 0) > 0 || view == OwnView.needs)
        _Narrow(
          ['تنتظر جوابك', if (counts case final counts?) formatNumber(counts.needs)].join(' '),
          isChosen: view == OwnView.needs,
          onTap: () => _choose(ref, OwnView.needs),
        ),
      // تُفتح من المال وحده، فتظهر ما دامت مفتوحة
      if (view == OwnView.running && slice == null)
        _Narrow('لم تصل بعد', isChosen: true, onTap: () {}),
      ...switch (slice?.place) {
        OwnPlace.yours => [
          for (final mark in const [OrderSlice.unprinted, OrderSlice.heldBack])
            if ((_count(mark) ?? 0) > 0 || slice == mark) toggle(mark),
        ],
        OwnPlace.arrived => [
          one(OrderSlice.today, 'اليوم'),
          one(OrderSlice.arrived, OrderSlice.arrived.label),
        ],
        OwnPlace.back || OwnPlace.ended => [
          one(OrderSlice.back, 'في الطريق إليك'),
          one(OrderSlice.ended, OrderSlice.ended.label),
        ],
        _ => const [],
      },
    ];
  }

  String? _countText(OrderSlice slice) => switch (_count(slice)) {
    final count? => formatNumber(count),
    null => null,
  };

  String get _sentence => switch (section.slice) {
    OrderSlice.unprinted => 'اطبع ملصقاتها قبل أن يأتي المندوب.',
    OrderSlice.heldBack => 'لا يأخذها المندوب حتى تعيدها له.',
    OrderSlice.yours || OrderSlice.going => 'لم يأخذها المندوب منك بعد.',
    OrderSlice.company => 'أخذناها منك، وتخرج إلى الزبائن.',
    OrderSlice.courier => 'خرجت إلى الزبائن.',
    OrderSlice.today || OrderSlice.arrived => 'استلمها الزبائن.',
    OrderSlice.back => 'لم يستلمها الزبائن، وترجع إليك.',
    OrderSlice.ended => 'أُلغيت، أو رجعت إليك، أو ضاعت.',
    null when section.view == OwnView.needs => 'لا نكمل توصيلها قبل جوابك.',
    null => 'كل ما لم يصل إلى الزبائن بعد.',
  };
}

/// مكان بعدده فوق اسمه، فتتسع الخمسة لعرض أصغر هاتف
class _PlaceButton extends StatelessWidget {
  const _PlaceButton(this.name, {required this.count, required this.isChosen, required this.onTap});
  final String name;
  final int? count;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final color = isChosen ? Palette.onHero : palette.ink;
    return MergeSemantics(
      child: Semantics(
        button: true,
        selected: isChosen,
        child: Material(
          color: isChosen ? palette.brand : palette.panel,
          shape: RoundedRectangleBorder(
            borderRadius: Shape.control,
            side: isChosen ? BorderSide.none : BorderSide(color: palette.line),
          ),
          child: InkWell(
            onTap: onTap,
            borderRadius: Shape.control,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 3, vertical: 8),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (count case final count?)
                    Text(
                      formatNumber(count),
                      style: Texts.figure.copyWith(fontSize: 20, height: 1.3, color: color),
                    ),
                  Text(
                    name,
                    textAlign: TextAlign.center,
                    style: Texts.small.copyWith(
                      height: 1.3,
                      fontWeight: FontWeight.w700,
                      color: color,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Narrow extends StatelessWidget {
  const _Narrow(this.label, {required this.isChosen, required this.onTap});
  final String label;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    selected: isChosen,
    child: AppButton(
      label,
      icon: isChosen ? LucideIcons.check : null,
      kind: isChosen ? ButtonKind.brand : ButtonKind.plain,
      isSmall: true,
      onPressed: onTap,
    ),
  );
}
