import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'theme.dart';

/// مبلغ باسمه على سطر. isMain لما ينظر إليه صاحبه أولاً
class AmountLine extends StatelessWidget {
  const AmountLine(
    this.label,
    this.amount, {
    super.key,
    this.isMain = false,
    this.isDifference = false,
  });
  final String label;
  final int amount;
  final bool isMain;

  /// فرق عن المطلوب، ناقصاً أو زائداً
  final bool isDifference;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    // بخط كبير على هاتف ضيق ينزل المبلغ تحت اسمه
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 12,
      children: [
        Text(label, style: isMain ? Texts.strong : TextStyle(color: palette.muted)),
        Text(
          formatNumber(amount),
          textDirection: TextDirection.ltr,
          style: isMain
              ? Texts.figure.copyWith(
                  fontSize: 26,
                  color: isDifference ? palette.bad : palette.good,
                )
              : Texts.strong,
        ),
      ],
    );
  }
}
