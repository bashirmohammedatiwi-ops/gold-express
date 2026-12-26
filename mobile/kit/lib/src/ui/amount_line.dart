import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'theme.dart';

/// مبلغ باسمه على سطر. isMain لما ينظر إليه صاحبه أولاً
class AmountLine extends StatelessWidget {
  const AmountLine(this.label, this.amount, {super.key, this.isMain = false});
  final String label;
  final int amount;
  final bool isMain;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Row(
      spacing: 12,
      children: [
        Expanded(
          child: Text(label, style: isMain ? Texts.strong : TextStyle(color: palette.muted)),
        ),
        Text(
          formatNumber(amount),
          style: isMain ? Texts.figure.copyWith(fontSize: 26, color: palette.good) : Texts.strong,
        ),
      ],
    );
  }
}
