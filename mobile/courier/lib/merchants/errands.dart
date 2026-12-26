import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

/// «أزياء ليان، الكرادة»
String placeName(String merchant, String? store) => [merchant, ?store].join('، ');

/// مدخل عمله مع التجار من قسم التوصيل
class ErrandsCard extends StatelessWidget {
  const ErrandsCard(this.errands, {super.key});
  final CourierErrands errands;

  @override
  Widget build(BuildContext context) {
    final CourierErrands(:pickups, :counts, :taken) = errands;
    final returns = counts.where((one) => one.kind == HandoverKind.returnValue).length;
    final toTake = pickups.length + counts.length - returns;
    final waits = [
      if (toTake > 0) 'استلام: $toTake',
      if (returns > 0) 'رواجع تسلّمها: $returns',
      if (taken > 0) '$taken معك تنتظر المخزن',
    ].join('، ');
    return AppCard.rows([
      LineRow(
        mark: const Icon(LucideIcons.store),
        title: 'التجار',
        note: waits.isEmpty ? 'لا طلب استلام لك الآن' : waits,
        onTap: () => context.go('/merchants'),
      ),
    ]);
  }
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
