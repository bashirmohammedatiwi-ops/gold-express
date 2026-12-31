import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// رفضها ودفع أجرة توصيلها: كاملة بضغطة، أو أقل منها باللوحة. ما يأخذه يدخل نقده
class RefusalFee extends StatefulWidget {
  const RefusalFee({super.key, required this.fee, required this.paid, required this.onPaid});
  final int fee;

  /// null: لم يدفع
  final int? paid;
  final ValueChanged<int?> onPaid;

  /// ما لا يقبله السيرفر يُعرف هنا، فلا يعود إليه بعد أن يغادر الباب
  static String? problemOf(int? paid, int fee) => switch (paid) {
    null => null,
    0 => 'اكتب ما دفعه، أو اختر «لم يدفع»',
    > 0 when paid > fee => 'أجرة توصيلها ${formatNumber(fee)}، وما زاد عنها يعود للزبون',
    _ when paid % cashStep != 0 => 'المبلغ من مضاعفات ${formatNumber(cashStep)}',
    _ => null,
  };

  @override
  State<RefusalFee> createState() => _RefusalFeeState();
}

class _RefusalFeeState extends State<RefusalFee> {
  static const _mostDigits = 7;
  bool _isLess = false;

  void _choose(int? paid, {bool isLess = false}) {
    setState(() => _isLess = isLess);
    widget.onPaid(paid);
  }

  void _add(String digits) {
    final next = int.parse('${widget.paid ?? 0}$digits');
    if ('$next'.length <= _mostDigits) widget.onPaid(next);
  }

  @override
  Widget build(BuildContext context) {
    final RefusalFee(:fee, :paid) = widget;
    final problem = RefusalFee.problemOf(paid, fee);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 9,
      children: [
        const Text('هل دفع أجرة التوصيل؟', style: Texts.strong),
        ChoiceRow('لم يدفع', isChosen: paid == null, onTap: () => _choose(null)),
        ChoiceRow(
          'دفعها كاملة: ${formatNumber(fee)}',
          isChosen: paid != null && !_isLess,
          onTap: () => _choose(fee),
        ),
        ChoiceRow(
          _isLess ? 'دفع ${formatNumber(paid ?? 0)}' : 'دفع أقل منها',
          note: _isLess ? problem : null,
          isChosen: _isLess,
          onTap: () => _choose(0, isLess: true),
        ),
        if (_isLess)
          NumberPad(onDigits: _add, onErase: () => widget.onPaid((widget.paid ?? 0) ~/ 10)),
      ],
    );
  }
}
