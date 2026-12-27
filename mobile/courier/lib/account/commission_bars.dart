import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// عمولته في آخر شهر عمل فيه، وأيامه الأخيرة أعمدة. لا عمود ليوم لم يسلّم فيه
class CommissionBars extends StatelessWidget {
  const CommissionBars(this.days, {super.key});

  /// الأحدث أولاً. السيرفر يعطي الشهر كاملاً، فمجموعه صحيح
  final List<OwnPastDay> days;

  static const _most = 7;
  static const _tallest = 64.0;

  static String _monthOf(OwnPastDay day) => day.day.substring(0, 7);

  @override
  Widget build(BuildContext context) {
    final latest = days.first;
    final total = days
        .where((one) => _monthOf(one) == _monthOf(latest))
        .fold(0, (sum, one) => sum + one.commission);
    final shown = days.take(_most).toList().reversed;
    final top = shown.map((one) => one.commission).reduce(max);
    return AppCard(
      children: [
        MergeSemantics(
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 12,
            children: [
              Text('عمولتك في ${formatMonth(latest.day)}', style: Texts.strong),
              Text(formatNumber(total), style: Texts.figure.copyWith(fontSize: 25)),
            ],
          ),
        ),
        // الأيام نفسها أسطر تحتها، فلا يقرؤها قارئ الشاشة مرتين
        ExcludeSemantics(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            spacing: 7,
            children: [
              for (final one in shown)
                Expanded(
                  child: _Bar(
                    one,
                    height: top == 0 ? 0 : _tallest * one.commission / top,
                    isLatest: one == latest,
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar(this.day, {required this.height, required this.isLatest});
  final OwnPastDay day;
  final double height;
  final bool isLatest;

  static const _shortest = 5.0;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    spacing: 6,
    children: [
      DecoratedBox(
        decoration: BoxDecoration(
          color: isLatest ? Palette.gold : context.palette.brand,
          borderRadius: const BorderRadius.all(Radius.circular(6)),
        ),
        child: SizedBox(height: max(height, _shortest), width: double.infinity),
      ),
      Text(
        '${DateTime.parse(day.day).day}',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
    ],
  );
}
