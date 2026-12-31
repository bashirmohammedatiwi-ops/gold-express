import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// المحطات الأربع التي يمر بها كل طلب، بترتيبها. وما خرج منها له مكانه تحتها
const road = [OwnPlace.yours, OwnPlace.company, OwnPlace.courier, OwnPlace.arrived];

extension PlaceLook on OwnPlace {
  IconData get icon => switch (this) {
    OwnPlace.yours => LucideIcons.store,
    OwnPlace.company => LucideIcons.warehouse,
    OwnPlace.courier => LucideIcons.bike,
    OwnPlace.arrived => LucideIcons.check,
    OwnPlace.back => LucideIcons.packageOpen,
    OwnPlace.ended || OwnPlace.unknown => LucideIcons.ban,
  };

  /// معيّن المكان في القوائم. ذهبي لما عنده، لأن يده هي التي تحركه
  Widget get mark => switch (this) {
    OwnPlace.yours => DiamondIcon(icon, tone: Tone.warn),
    OwnPlace.arrived => DiamondIcon(icon, tone: Tone.good),
    OwnPlace.back => DiamondIcon.back(icon),
    _ => DiamondIcon(icon),
  };
}

/// أين الطلب الآن بجملة واحدة، ومنها يعرف التاجر هل بقي عليه شيء.
/// نفس جمل بوابته: apps/web/src/features/portal/orders/where.ts
String whereIs(OwnShipmentRow order) => _sentence(
  title: inOrderWords(order.title),
  need: order.need,
  place: order.place,
  stage: order.stage,
  step: order.next?.step,
  isPrinted: order.isPrinted,
  isHeldBack: order.isHeldBack,
  postponedTo: order.postponedTo,
  courier: order.courierName,
  changedAt: order.statusChangedAt,
);

String whereIsFile(OwnShipment order) => _sentence(
  title: inOrderWords(order.title),
  need: order.need,
  place: order.place,
  stage: order.stage,
  step: order.next?.step,
  isPrinted: order.isPrinted,
  isHeldBack: order.isHeldBack,
  postponedTo: order.postponedTo,
  courier: order.courierName,
  changedAt: order.statusChangedAt,
);

String _sentence({
  required String title,
  required OwnNeed? need,
  required OwnPlace place,
  required OwnStage? stage,
  required OwnStep? step,
  required bool isPrinted,
  required bool isHeldBack,
  required String? postponedTo,
  required String? courier,
  required String changedAt,
}) {
  // ما ينتظر جوابه يُقال قبل المكان: «رقم الهاتف خطأ»
  if (need != null) return title;
  switch (place) {
    case OwnPlace.yours:
      if (isHeldBack) return 'أبقيته عندك، فلا يأخذه المندوب';
      if (step == OwnStep.confirmCount) return 'عدّه المندوب، وينتظر تأكيدك';
      if (!isPrinted) return 'لم يُرسل بعد، وملصقه لم يُطبع';
      if (step == OwnStep.askCourier) return 'جاهز، ولم تطلب المندوب بعد';
      return 'جاهز، وينتظر المندوب';
    case OwnPlace.company:
      if (postponedTo != null) return 'مؤجل إلى ${formatDay(postponedTo)}';
      if (stage == OwnStage.taken) return 'استلمناه منك، وفي طريقه إلى مخزننا';
      return title == 'بين الفروع' ? 'في الطريق بين فروعنا' : 'في مخزننا، ويخرج مع المندوب';
    case OwnPlace.courier:
      if (postponedTo != null) return 'مع المندوب، ومؤجل إلى ${formatDay(postponedTo)}';
      if (title.startsWith('لم يُسلَّم')) return title;
      return courier == null ? 'خرج إلى الزبون' : 'خرج به $courier إلى الزبون';
    case OwnPlace.arrived || OwnPlace.back || OwnPlace.ended || OwnPlace.unknown:
      // «وصل» كلمة مكانه في كل شاشاته، لا «سُلّم»
      final day = formatDate(changedAt);
      return title == 'سُلّم' ? 'وصل $day' : '${title.replaceAll('سُلّم', 'وصل')}، $day';
  }
}
