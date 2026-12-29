import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';

/// يفتح «شحناتي» على قسم منها
void openOrders(BuildContext context, WidgetRef ref, OwnView view, {bool today = false}) {
  ref.read(ordersViewProvider.notifier).choose(view, today: today);
  context.go('/orders');
}

/// أين شحناته الآن: ثلاثة أعداد، كل واحد يفتح قائمته
class WhereNow extends ConsumerWidget {
  const WhereNow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => Loaded(
    ref.watch(countsProvider),
    onRetry: () => ref.invalidate(countsProvider),
    builder: (counts) => Row(
      spacing: 10,
      children: [
        for (final (view, label, count, mark) in [
          (
            OwnView.running,
            'جارية',
            counts.running,
            const DiamondIcon(LucideIcons.bike, tone: Tone.warn),
          ),
          (
            OwnView.delivered,
            'سُلّمت اليوم',
            counts.deliveredToday,
            const DiamondIcon(LucideIcons.check, tone: Tone.good),
          ),
          (
            OwnView.returning,
            'راجعة',
            counts.returning,
            const DiamondIcon.back(LucideIcons.packageOpen),
          ),
        ])
          Expanded(
            child: CountCard(
              label,
              count,
              mark: mark,
              onTap: () => openOrders(context, ref, view, today: view == OwnView.delivered),
            ),
          ),
      ],
    ),
  );
}

/// أحدث ما في الطريق، لمن لا شيء ينتظره
class NewestRunning extends ConsumerWidget {
  const NewestRunning({super.key});

  static const OrdersFilter _running = (view: OwnView.running, q: '', today: false);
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
