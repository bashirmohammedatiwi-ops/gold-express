import 'package:dahab_kit/dahab_kit.dart';

/// لماذا لم تُسلَّم: ما يُسأل بعده، وأسبابه كما يعرفها السيرفر
enum FailGroup {
  noAnswer('none', 'لا يرد أو غير موجود', [
    FailChoice('لا يرد', FailureReason.noAnswer),
    FailChoice('غير موجود', FailureReason.notAvailable),
    FailChoice('الهاتف لا يعمل', FailureReason.phoneOff),
    FailChoice('رقم خطأ', FailureReason.wrongNumber),
  ]),
  date('date', 'متى يناسبه؟', []),
  refuses('refuse', 'لماذا لا يريدها؟', [
    FailChoice('رفضها بعد الوصول', FailureReason.refused),
    // السبب نفسه في السيرفر، والملاحظة تفرق بينهما للتاجر
    FailChoice('لم يطلبها أصلاً', FailureReason.refused, note: 'لم يطلبها أصلاً'),
    FailChoice('لا تناسبه', FailureReason.unsuitableProduct),
    FailChoice('مشكلة مع المندوب', FailureReason.courierProblem),
  ]),
  address('address', 'ما مشكلة العنوان؟', [
    FailChoice('العنوان خطأ', FailureReason.addressProblem),
    FailChoice('العنوان ناقص', FailureReason.addressProblem, note: 'العنوان ناقص'),
  ]);

  const FailGroup(this.path, this.title, this.choices);
  final String path;
  final String title;
  final List<FailChoice> choices;
}

class FailChoice {
  const FailChoice(this.label, this.reason, {this.note});
  final String label;
  final FailureReason reason;
  final String? note;
}
