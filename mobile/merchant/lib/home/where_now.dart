import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../session/me.dart';
import '../shipments/shipment_data.dart';
import '../shipments/where.dart';
import '../store/phone_store.dart';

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
  Widget build(BuildContext context, WidgetRef ref) {
    final counts = ref.watch(countsProvider);
    final last = counts.hasValue ? null : ref.watch(lastCountsProvider).value;
    if (last != null) {
      return _LastKnown(last, isComing: !counts.hasError && ref.watch(openedFromProvider) == null);
    }
    return Loaded(
      counts,
      onRetry: () => ref.invalidate(countsProvider),
      builder: (counts) => AppCard(
        padding: _padding,
        children: [
          _road(counts, onOpen: (slice) => openOrders(context, ref, slice.view, slice: slice)),
          if (counts.returning > 0) _Returning(counts.returning),
        ],
      ),
    );
  }

  static const _padding = EdgeInsets.fromLTRB(8, 16, 8, 12);
}

/// [readAt] يوم الأعداد إذا كانت من الهاتف، فما وصل أمس لا يُقرأ على أنه وصل اليوم
Road _road(OwnShipmentCounts counts, {DateTime? readAt, void Function(OrderSlice slice)? onOpen}) {
  RoadStop stop(OrderSlice slice, int count, [String? name]) => RoadStop(
    slice.place.icon,
    name ?? slice.label,
    count: count,
    onTap: onOpen == null ? null : () => onOpen(slice),
  );
  final day = readAt == null ? 'اليوم' : formatDate(readAt.toIso8601String());
  return Road([
    stop(OrderSlice.yours, counts.yours),
    stop(OrderSlice.company, counts.company),
    stop(OrderSlice.courier, counts.courier),
    stop(OrderSlice.today, counts.deliveredToday, 'وصل $day'),
  ], calls: onOpen != null && counts.yours > 0);
}

/// آخر ما وصل هذا الهاتف، إلى أن يصل الجديد. لا يفتح شيئاً، فقائمته ليست في الهاتف
class _LastKnown extends StatelessWidget {
  const _LastKnown(this.last, {required this.isComing});
  final Kept<OwnShipmentCounts> last;

  /// الجديد في الطريق، فلا ننبّه إلى انقطاع لم يحدث
  final bool isComing;

  @override
  Widget build(BuildContext context) {
    final counts = last.content;
    final muted = Texts.body.copyWith(color: context.palette.muted);
    return AppCard(
      padding: WhereNow._padding,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: isComing
              ? Text('أعداد ${last.since}، ونحدّثها الآن…', style: muted)
              : Notice('أعداد قديمة، من ${last.since}', tone: Tone.warn),
        ),
        _road(counts, readAt: last.readAt),
        if (counts.returning > 0 || counts.unprinted > 0)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Text(
              [
                if (counts.unprinted > 0) 'بلا ملصق: ${formatNumber(counts.unprinted)}',
                if (counts.returning > 0) 'راجعة إليك: ${formatNumber(counts.returning)}',
              ].join('، '),
              style: muted,
            ),
          ),
      ],
    );
  }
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
