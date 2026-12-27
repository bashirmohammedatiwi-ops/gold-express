import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import '../reach.dart';

/// «أزياء ليان، الكرادة»
String placeName(String merchant, String? store) => [merchant, ?store].join('، ');

/// عمله مع التجار بالأعداد
extension ErrandsInWords on CourierErrands {
  int get returns => counts.where((one) => one.kind == HandoverKind.returnValue).length;
  int get toTake => pickups.length + counts.length - returns;

  /// null: لا شيء ينتظره
  String? get inWords {
    final waits = [
      if (toTake > 0) 'استلام: $toTake',
      if (returns > 0) 'رواجع تسلّمها: $returns',
      if (taken > 0) '$taken معك تنتظر المخزن',
    ].join('، ');
    return waits.isEmpty ? null : waits;
  }
}

/// مدخل عمله مع التجار من قسم التوصيل
class ErrandsCard extends StatelessWidget {
  const ErrandsCard(this.errands, {super.key});
  final CourierErrands errands;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    LineRow(
      mark: const Icon(LucideIcons.store),
      title: 'التجار',
      note: errands.inWords ?? 'لا طلب استلام لك الآن',
      onTap: () => context.go('/merchants'),
    ),
  ]);
}

/// كيف يصل إلى التاجر أو يكلمه
class ReachMerchant extends StatelessWidget {
  const ReachMerchant({super.key, required this.address, required this.phone});
  final String? address;
  final String phone;

  @override
  Widget build(BuildContext context) => Reach(
    phone: phone,
    map: switch (address) {
      final address? => mapSearch(address),
      null => null,
    },
    whatsApp: whatsAppChat(phone),
  );
}

/// شاشة عن طلب استلام في قائمته. أُلغي أو أُخذ وهي مفتوحة: يعرف ذلك
class OfPickup extends ConsumerWidget {
  const OfPickup(this.id, {super.key, required this.builder});
  final int id;
  final Widget Function(BuildContext context, CourierPickup pickup) builder;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final pickups = ref.watch(workDayProvider)?.server.errands.pickups ?? const [];
    final pickup = pickups.where((one) => one.id == id).firstOrNull;
    if (pickup != null) return builder(context, pickup);
    return AppScreen(
      title: 'طلب استلام',
      onBack: () => context.go('/merchants'),
      children: const [Notice('لم يعد هذا الطلب عندك.')],
    );
  }
}
