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
      final day = formatDate(changedAt);
      return title == 'سُلّم' ? 'وصل $day' : '${arrivedWord(title)}، $day';
  }
}

/// «وصل» كلمة مكانه في كل شاشاته، لا «سُلّم»
String arrivedWord(String title) => title.replaceAll('سُلّم', 'وصل');

/// متى يصير «الصافي لك» له. رقم أخضر وحده يُقرأ كأنه صار في يده.
/// نفس جمل بوابته هنا وفي [chargeOfReturn]: apps/web/src/features/portal/orders/where.ts
String whenYours(OwnPlace place) =>
    place == OwnPlace.arrived ? 'صار في حسابك.' : 'يُحسب لك عندما يدفع الزبون.';

/// كم على صاحبه عن طلب يرجع إليه أو رجع. null لمن لا يرى الأجرة، ولما لا نعرفه
String? chargeOfReturn(OwnShipment order) {
  final back = order.back;
  final paid = back?.paidByCustomer;
  if (back == null || paid == null) return null;
  final charge = switch (back.owed) {
    null when order.siblings.isEmpty => null,
    null => 'أجرة الراجع تُعرف عندما تنتهي بقية طرود الطلب.',
    0 => 'لا أجرة عليك.',
    final owed when back.isCharged => 'حُسبت عليك أجرة الراجع ${formatNumber(owed)}.',
    final owed => 'تُحسب عليك أجرة الراجع ${formatNumber(owed)} عند رجوعه.',
  };
  final said = [if (paid > 0) 'دفع الزبون أجرة التوصيل ${formatNumber(paid)}.', ?charge];
  return said.isEmpty ? null : said.join(' ');
}

/// لماذا عليه هذه الخطوة، بجملة تحت مكان الطلب. نفس جمل بوابته: order-page.tsx
String? whyNext(OwnStep? step) => switch (step) {
  OwnStep.print => 'بلا ملصق لا يعرف المندوب أين يذهب به. اطبعه وألصقه على الطرد.',
  OwnStep.askCourier => 'اطلب المندوب ليأخذه من عندك.',
  OwnStep.release => 'لا يأخذه المندوب حتى تعيده له.',
  OwnStep.fixPhone => 'لا يصل المندوب إلى الزبون بهذا الرقم.',
  OwnStep.fixAddress => 'المندوب يحتاج نقطة دالة أوضح.',
  OwnStep.answer => 'تعذّر ما طلبت تغييره. اطلب غيره، أو ألغِ التغيير.',
  OwnStep.confirmCount => 'عدّه المندوب مع غيره. قارن العدد ثم أكّد.',
  OwnStep.confirmReturn => 'أعدناه إليك في كشف. أكّد أنه وصلك.',
  OwnStep.collect => 'رجع، وينتظرك في فرعنا.',
  OwnStep.raiseAmount => 'المبلغ أقل من أجرة التوصيل.',
  OwnStep.answerAmount || OwnStep.unknown || null => null,
};

/// اسم المكان وحده عنواناً. وما ينتظر جوابه يُقال بدلاً منه
String whereTitle(OwnShipment order) => order.need != null
    ? whereIsFile(order)
    : order.isHeldBack
    ? 'أبقيته عندك'
    : order.place == OwnPlace.yours && order.next?.step != OwnStep.confirmCount
    ? 'عندك، لم يُرسل بعد'
    : order.place.label;
