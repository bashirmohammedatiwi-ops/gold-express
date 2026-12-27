import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../shipments/shipment_data.dart';
import 'needs.dart';

/// كل ما ينتظر جوابه في مكان واحد
class NeedsScreen extends ConsumerWidget {
  const NeedsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final needs = needsOf(ref);
    final orders = ref.watch(ordersProvider(neededOrders));
    final hasMore = orders.value?.nextCursor != null;
    return AppScreen(
      title: 'تحتاجك',
      subtitle: needs.isEmpty || hasMore ? null : needsText(needs.length),
      onBack: () => context.go('/home'),
      onRefresh: () async {
        refreshNeeds(ref);
        await ref.read(ordersProvider(neededOrders).future);
      },
      children: [
        for (final (index, need) in needs.indexed) need.card(isFirst: index == 0),
        if (hasMore)
          AppButton(
            'أكثر',
            kind: ButtonKind.plain,
            onPressed: ref.read(ordersProvider(neededOrders).notifier).more,
          )
        else if (needs.isEmpty)
          Loaded(
            orders,
            onRetry: () => ref.invalidate(ordersProvider(neededOrders)),
            builder: (_) => const Milestone('لا شيء ينتظرك الآن', stamp: Stamp()),
          ),
      ],
    );
  }
}
