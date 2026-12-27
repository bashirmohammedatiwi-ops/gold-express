import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

String storesText(bool allStores, List<MemberStore> stores) => allStores
    ? 'كل المتاجر'
    : stores.isEmpty
    ? 'شحنات الحساب'
    : stores.map((store) => store.name).join('، ');

/// جملتان تكفيان أغلب التجار. لموظف موجود تأتيان من السيرفر، ففيهما ما فُتح له أو أُغلق عنه
class CanAndCannot extends StatelessWidget {
  const CanAndCannot({super.key, required this.can, required this.cannot});

  /// عمل لم يُعطَ لأحد بعد
  CanAndCannot.of(MemberJob job, {super.key}) : can = job.can, cannot = job.cannot;

  final String can;
  final String cannot;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      _Sentence('مسموح', can, CardTone.good),
      if (cannot.isNotEmpty) _Sentence('غير مسموح', cannot, CardTone.bad),
    ],
  );
}

class _Sentence extends StatelessWidget {
  const _Sentence(this.title, this.text, this.tone);
  final String title;
  final String text;
  final CardTone tone;

  @override
  Widget build(BuildContext context) => AppCard(
    tone: tone,
    spacing: 4,
    children: [
      Text(title, style: Texts.strong),
      Text('$text.'),
    ],
  );
}
