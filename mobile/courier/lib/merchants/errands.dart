import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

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

/// أين المكان وكيف يتصل به
class PlaceCard extends StatelessWidget {
  const PlaceCard({super.key, required this.address, required this.phone, this.note});
  final String? address;
  final String phone;
  final String? note;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    if (address case final address?) LineRow(label: 'العنوان', title: address),
    if (note case final note?) LineRow(label: 'ملاحظته', title: note),
    LineRow(
      title: 'اتصل بالتاجر',
      note: formatPhone(phone),
      mark: const Icon(LucideIcons.phone),
      onTap: () => launchUrl(Uri(scheme: 'tel', path: phone)),
    ),
  ]);
}
