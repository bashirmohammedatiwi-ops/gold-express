import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';

extension SeesAmounts on MemberNow {
  /// من يجهّز ويسلّم لا يعنيه المبلغ، ويبقى على الملصق وحده. إلا إذا فُتحت له الأجرة أو المال
  bool get seesAmounts =>
      job != MemberJob.packing || can(MemberPower.feeRead) || can(MemberPower.moneyUse);
}

/// ما يدفعه الزبون، وما نأخذه منه، وما يبقى للتاجر. رقم واحد لكل معنى، وبالأسماء نفسها في
/// الطلب الجديد وبعد الحفظ وفي صفحة الطلب.
/// [fee] فارغة لمن لا يرى الأجرة، فلا يُقال له شيء عنها
class PayLines extends StatelessWidget {
  const PayLines({super.key, required this.pays, required this.fee, this.net});
  final int pays;
  final int? fee;

  /// كما حسبه السيرفر. وقبل الحفظ نطرحه نحن
  final int? net;

  @override
  Widget build(BuildContext context) => switch (fee) {
    _ when pays == 0 => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('الزبون دفع لك مسبقاً، فلا نأخذ منه شيئاً', style: Texts.strong),
        if (fee case final fee?)
          Text(
            'أجرة التوصيل ${formatNumber(fee)} عليك.',
            style: Texts.body.copyWith(color: context.palette.muted),
          ),
      ],
    ),
    null => Equation(const [], result: ('يدفع الزبون', pays)),
    final fee => Equation(
      [('يدفع الزبون', pays), ('أجرة التوصيل', -fee)],
      result: ('الصافي لك', net ?? pays - fee),
    ),
  };
}
