import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../shipments/shipment_data.dart';
import '../shipments/where.dart';

/// يفتح «الطلبات» على قسم منها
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

/// المحطات الأربع بأعدادها، وكل رقم يفتح ما يدخل في عدّه. والراجع خارج الطريق، فله سطره
class WhereNow extends ConsumerWidget {
  const WhereNow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Loaded(
    ref.watch(countsProvider),
    onRetry: () => ref.invalidate(countsProvider),
    builder: (counts) {
      RoadStop stop(OrderSlice slice, int count, [String? name]) => RoadStop(
        slice.place.icon,
        name ?? slice.label,
        count: count,
        onTap: () => openOrders(context, ref, slice.view, slice: slice),
      );
      return AppCard(
        padding: const EdgeInsets.fromLTRB(8, 16, 8, 12),
        children: [
          Road([
            stop(OrderSlice.yours, counts.yours),
            stop(OrderSlice.company, counts.company),
            stop(OrderSlice.courier, counts.courier),
            stop(OrderSlice.today, counts.deliveredToday, 'وصل اليوم'),
          ], calls: counts.yours > 0),
          if (counts.returning > 0) _Returning(counts.returning),
        ],
      );
    },
  );
}

class _Returning extends ConsumerWidget {
  const _Returning(this.count);
  final int count;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = context.palette;
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: Material(
          color: palette.backWash,
          borderRadius: Shape.control,
          child: InkWell(
            borderRadius: Shape.control,
            onTap: () => openOrders(context, ref, OwnView.returning),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              child: Row(
                spacing: 10,
                children: [
                  Icon(LucideIcons.rotateCcw, size: 20, color: palette.back),
                  Expanded(
                    child: Text(
                      'راجعة إليك: ${formatNumber(count)}',
                      style: Texts.strong.copyWith(color: palette.back),
                    ),
                  ),
                  Icon(LucideIcons.chevronLeft, size: 20, color: palette.back),
                ],
              ),
            ),
          ),
        ),
      ),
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
