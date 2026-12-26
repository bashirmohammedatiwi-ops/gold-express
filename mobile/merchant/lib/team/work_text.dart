import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

String storesText(bool allStores, List<MemberStore> stores) => allStores
    ? 'كل المتاجر'
    : stores.isEmpty
    ? 'شحنات الحساب'
    : stores.map((store) => store.name).join('، ');

/// جملتان تكفيان أغلب التجار: ما يستطيعه هذا العمل، وما لا يستطيعه
class CanAndCannot extends StatelessWidget {
  const CanAndCannot(this.job, {super.key});
  final MemberJob job;

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 14,
    children: [
      _Sentence(LucideIcons.check, 'يستطيع', job.can, context.palette.good),
      _Sentence(LucideIcons.x, 'لا يستطيع', job.cannot, context.palette.bad),
    ],
  );
}

class _Sentence extends StatelessWidget {
  const _Sentence(this.icon, this.title, this.text, this.color);
  final IconData icon;
  final String title;
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Row(
        spacing: 10,
        children: [
          Icon(icon, size: 21, color: color),
          Text(title, style: Texts.strong.copyWith(color: color)),
        ],
      ),
      Text('$text.'),
    ],
  );
}
