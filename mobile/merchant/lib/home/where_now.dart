import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';

/// يفتح «شحناتي» على قسم منها
void openOrders(
  BuildContext context,
  WidgetRef ref,
  OwnView view, {
  bool today = false,
  OrderSlice? slice,
}) {
  ref.read(ordersViewProvider.notifier).choose(view, slice: today ? OrderSlice.today : slice);
  context.go('/orders');
}

/// كل رقم يفتح ما يدخل في عدّه. المؤجّل عند التاجر جزء مما عنده، لا يُجمع مع بقية الأعداد.
class WhereNow extends ConsumerWidget {
  const WhereNow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Loaded(
    ref.watch(countsProvider),
    onRetry: () => ref.invalidate(countsProvider),
    builder: (counts) {
      final p = context.palette;
      final cards = [
        (null, counts.returning, LucideIcons.packageOpen, p.back, p.backWash),
        (OrderSlice.today, counts.deliveredToday, LucideIcons.circleCheck, p.good, p.goodWash),
        (OrderSlice.heldBack, counts.heldBack, LucideIcons.clock, p.goldText, p.goldWash),
        (OrderSlice.yours, counts.yours, LucideIcons.package, p.link, p.wash),
        (OrderSlice.company, counts.company, LucideIcons.warehouse, p.link, p.wash),
        (OrderSlice.courier, counts.courier, LucideIcons.bike, p.link, p.wash),
      ];
      return LayoutBuilder(
        builder: (context, box) {
          final single = box.maxWidth < 278 || MediaQuery.textScalerOf(context).scale(1) > 1.45;
          final width = single ? box.maxWidth : (box.maxWidth - 10) / 2;
          return Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final (slice, count, icon, color, fill) in cards)
                SizedBox(
                  width: width,
                  child: _Status(
                    name: slice == OrderSlice.today ? 'سُلّمت اليوم' : slice?.label ?? 'راجعة',
                    count: count,
                    icon: icon,
                    color: color,
                    fill: fill,
                    onTap: () =>
                        openOrders(context, ref, slice?.view ?? OwnView.returning, slice: slice),
                  ),
                ),
            ],
          );
        },
      );
    },
  );
}

class _Status extends StatelessWidget {
  const _Status({
    required this.name,
    required this.count,
    required this.icon,
    required this.color,
    required this.fill,
    required this.onTap,
  });
  final String name;
  final int count;
  final IconData icon;
  final Color color;
  final Color fill;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: true,
      child: Material(
        color: context.palette.panel,
        shape: RoundedRectangleBorder(
          side: BorderSide(color: context.palette.line),
          borderRadius: Shape.control,
        ),
        child: InkWell(
          borderRadius: Shape.control,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 6,
              children: [
                Row(
                  spacing: 8,
                  children: [
                    Expanded(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: AlignmentDirectional.centerStart,
                        child: Text(
                          formatNumber(count),
                          style: Texts.figure.copyWith(fontSize: 24, color: context.palette.ink),
                        ),
                      ),
                    ),
                    DecoratedBox(
                      decoration: BoxDecoration(color: fill, borderRadius: Shape.pill),
                      child: Padding(
                        padding: const EdgeInsets.all(7),
                        child: Icon(icon, size: 18, color: color),
                      ),
                    ),
                  ],
                ),
                Text(
                  name,
                  style: Texts.small.copyWith(
                    color: context.palette.muted,
                    fontWeight: FontWeight.w600,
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

/// أحدث ما في الطريق، لمن لا شيء ينتظره
class NewestRunning extends ConsumerWidget {
  const NewestRunning({super.key});

  static const OrdersFilter _running = (view: OwnView.running, q: '', slice: null);
  static const _most = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final newest = ref.watch(ordersProvider(_running)).value?.items ?? const <OwnShipmentRow>[];
    if (newest.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        TitleWithAll('أحدث الجارية', onAll: () => openOrders(context, ref, OwnView.running)),
        AppCard.rows([for (final one in newest.take(_most)) OrderRow(one)]),
      ],
    );
  }
}

/// اسم قسم، وبجانبه عدده، وما يفتح كله
class TitleWithAll extends StatelessWidget {
  const TitleWithAll(this.title, {super.key, this.count, required this.onAll});
  final String title;
  final String? count;
  final VoidCallback? onAll;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Wrap(
          spacing: 10,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SectionTitle(title),
            if (count case final count?) Pill(count, tone: PillTone.moving),
          ],
        ),
      ),
      if (onAll != null) AppButton('كلها', kind: ButtonKind.quiet, isSmall: true, onPressed: onAll),
    ],
  );
}
