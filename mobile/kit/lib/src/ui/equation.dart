import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'theme.dart';

/// كيف جاء المبلغ: من أين بدأ، وما نقص منه، ثم ما بقي. سطر لكل رقم، والأخير هو الجواب
class Equation extends StatelessWidget {
  const Equation(this.lines, {super.key, required this.result, this.color});

  /// ما يُطرح منها بالسالب
  final List<(String, int)> lines;
  final (String, int) result;

  /// لون الجواب إن كان له معنى آخر، كدفعة رُفضت
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 6,
      children: [
        for (final (name, amount) in lines) _Line(name, amount),
        if (lines.isNotEmpty) Divider(height: 7, thickness: 1, color: palette.line),
        _Line(result.$1, result.$2, isResult: true, color: color),
      ],
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.name, this.amount, {this.isResult = false, this.color});
  final String name;
  final int amount;
  final bool isResult;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final text = amount < 0 ? '− ${formatNumber(-amount)}' : formatNumber(amount);
    // بخط كبير على هاتف ضيق ينزل المبلغ تحت اسمه
    return MergeSemantics(
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12,
        children: [
          Text(name, style: isResult ? Texts.strong : Texts.body.copyWith(color: palette.muted)),
          Text(
            text,
            textDirection: TextDirection.ltr,
            style: isResult
                ? Texts.figure.copyWith(
                    fontSize: 25,
                    height: 1.3,
                    color: color ?? (amount < 0 ? palette.bad : palette.good),
                  )
                : Texts.strong,
          ),
        ],
      ),
    );
  }
}
