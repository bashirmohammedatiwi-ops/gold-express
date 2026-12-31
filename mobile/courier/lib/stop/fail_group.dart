import 'package:dahab_kit/dahab_kit.dart';

/// لماذا لم تُسلَّم: ما يُسأل بعده، وأي معانٍ تدخل فيه.
/// ما أوقفه التاجر يصل من التاجر نفسه، وما لم يصل رمزه له طريقه عند الرمز، فلا يُختاران هنا
enum FailGroup {
  noAnswer('none', 'لا يرد أو غير موجود', [
    FailureReason.noAnswer,
    FailureReason.notAvailable,
    FailureReason.phoneOff,
    FailureReason.wrongNumber,
  ]),
  date('date', 'متى يناسبه؟', []),
  refuses('refuse', 'لماذا لا يريدها؟', [
    FailureReason.refused,
    FailureReason.unsuitableProduct,
    FailureReason.courierProblem,
  ]),
  address('address', 'ما مشكلة العنوان؟', [FailureReason.addressProblem]);

  const FailGroup(this.path, this.title, this.reasons);
  final String path;
  final String title;
  final List<FailureReason> reasons;

  /// السبب نفسه في السيرفر، والملاحظة تفرق بينهما للتاجر
  static const _notes = {
    FailureReason.refused: 'لم يطلبها أصلاً',
    FailureReason.addressProblem: 'العنوان ناقص',
  };

  /// ما كتبته الإدارة. وهاتف لم يقرأه بعد يعرض ما يعرفه السيرفر دائماً
  List<FailChoice> choices(List<CourierReason> known) => [
    for (final reason in reasons)
      for (final (index, choice) in _meaning(reason, known).indexed) ...[
        choice,
        if (_notes[reason] case final note? when index == 0)
          FailChoice(note, reason, id: choice.id, note: note),
      ],
  ];

  List<FailChoice> _meaning(FailureReason reason, List<CourierReason> known) => known.isEmpty
      ? [FailChoice(reason.label, reason)]
      : [
          for (final one in known)
            if (one.code == reason && one.parentId == null)
              FailChoice(one.label, reason, id: one.id, details: detailsOf(known, one.id)),
        ];
}

/// تفصيل السبب، إن كتبت له الإدارة تفصيلاً
List<CourierReason> detailsOf(List<CourierReason> known, int id) => [
  for (final one in known)
    if (one.parentId == id) one,
];

class FailChoice {
  const FailChoice(this.label, this.reason, {this.id, this.note, this.details = const []});
  final String label;
  final FailureReason reason;

  /// رقمه في قائمة الإدارة. null في هاتف لم يقرأها
  final int? id;
  final String? note;
  final List<CourierReason> details;
}
