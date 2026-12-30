import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'shipment_data.dart';

/// أربع حالات يومية مباشرة. لا يحتاج الموظف إلى سحب شريط لاكتشاف البقية.
class OrderSections extends ConsumerWidget {
  const OrderSections({super.key, required this.section, required this.counts});
  final OrderSection section;
  final OwnShipmentCounts? counts;

  static const _icons = {
    OwnView.needs: LucideIcons.clockAlert,
    OwnView.running: LucideIcons.package,
    OwnView.returning: LucideIcons.packageOpen,
    OwnView.delivered: LucideIcons.circleCheck,
    OwnView.ended: LucideIcons.packageX,
  };

  int? _count(OwnView view) => switch (view) {
    OwnView.needs => counts?.needs,
    OwnView.running => counts?.running,
    OwnView.returning => counts?.returning,
    _ => null,
  };

  void _choose(WidgetRef ref, OwnView view, [OrderSlice? slice]) =>
      ref.read(ordersViewProvider.notifier).choose(view, keepFilters: true, slice: slice);

  Future<void> _open(BuildContext context, WidgetRef ref, {required bool places}) async {
    final memberId = ref.read(nowProvider).memberId;
    final options = places ? _places() : _statuses();
    final selected = await showSheet<OrderSection>(
      context,
      title: places ? 'الشحنات الجارية' : 'كل الحالات',
      child: Builder(
        builder: (sheet) => AppCard(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          spacing: 0,
          children: [
            for (final option in options)
              Semantics(
                selected: option.active,
                child: LineRow(
                  title: option.label,
                  mark: DiamondIcon(option.icon, tone: option.active ? Tone.warn : Tone.neutral),
                  aside: Wrap(
                    spacing: 6,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    children: [
                      if (option.count case final count?)
                        Text(formatNumber(count), style: Texts.strong),
                      if (option.active)
                        Icon(LucideIcons.check, color: sheet.palette.link, size: 20),
                    ],
                  ),
                  onTap: () => Navigator.pop(sheet, option.section),
                ),
              ),
          ],
        ),
      ),
    );
    if (selected != null && context.mounted && memberId == ref.read(nowProvider).memberId) {
      _choose(ref, selected.view, selected.slice);
    }
  }

  List<_Option> _statuses() => [
    for (final entry in _icons.entries)
      (
        label: entry.key.label,
        icon: entry.value,
        count: _count(entry.key),
        active: section.view == entry.key,
        section: (view: entry.key, slice: null),
      ),
  ];

  List<_Option> _places() => [
    for (final (slice, icon, count) in [
      (null, LucideIcons.package, counts?.running),
      (OrderSlice.yours, LucideIcons.store, counts?.yours),
      (OrderSlice.unprinted, LucideIcons.printer, counts?.unprinted),
      (OrderSlice.heldBack, LucideIcons.clock, counts?.heldBack),
      (OrderSlice.company, LucideIcons.warehouse, counts?.company),
      (OrderSlice.courier, LucideIcons.truck, counts?.courier),
    ])
      (
        label: slice?.label ?? 'كل الجارية',
        icon: icon,
        count: count,
        active: section.slice == slice,
        section: (view: OwnView.running, slice: slice),
      ),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final (:view, :slice) = section;
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.15;
    final daily = [
      for (final status in _icons.keys)
        if (status != OwnView.ended)
          _SectionButton(
            [status.label, ?_count(status)].join(' '),
            selected: status == view,
            onTap: () => _choose(ref, status),
          ),
    ];
    final more = _SectionButton(
      view == OwnView.ended ? view.label : 'كل الحالات',
      selected: view == OwnView.ended,
      opensSheet: true,
      onTap: () => _open(context, ref, places: false),
    );
    final options = [
      if (view == OwnView.running)
        _SectionButton(
          slice?.label ?? 'كل الجارية',
          selected: slice != null,
          opensSheet: true,
          onTap: () => _open(context, ref, places: true),
        ),
      if (view == OwnView.delivered) ...[
        _SectionButton('كل المسلّمة', selected: slice == null, onTap: () => _choose(ref, view)),
        _SectionButton(
          OrderSlice.today.label,
          selected: slice == OrderSlice.today,
          onTap: () => _choose(ref, view, OrderSlice.today),
        ),
      ],
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        if (large) ...[_row(daily.take(2)), _row(daily.skip(2))] else _row(daily),
        if (large && options.isNotEmpty) ...[_row(options), more] else _row([...options, more]),
      ],
    );
  }

  Widget _row(Iterable<Widget> buttons) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 6,
      children: [for (final button in buttons) Expanded(child: button)],
    ),
  );
}

typedef _Option = ({String label, IconData icon, int? count, bool active, OrderSection section});

class _SectionButton extends StatelessWidget {
  const _SectionButton(
    this.label, {
    required this.selected,
    required this.onTap,
    this.opensSheet = false,
  });
  final String label;
  final bool selected;
  final bool opensSheet;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final color = selected
        ? Palette.onHero
        : opensSheet
        ? palette.link
        : palette.ink;
    return Semantics(
      selected: selected,
      button: true,
      child: Material(
        color: selected
            ? palette.brand
            : opensSheet
            ? palette.tint
            : palette.wash,
        borderRadius: Shape.control,
        child: InkWell(
          onTap: onTap,
          borderRadius: Shape.control,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 46),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 5),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: 5,
                children: [
                  Flexible(
                    child: Text(
                      label,
                      textAlign: TextAlign.center,
                      style: Texts.small.copyWith(fontWeight: FontWeight.w700, color: color),
                    ),
                  ),
                  if (opensSheet) Icon(LucideIcons.chevronDown, size: 17, color: color),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
