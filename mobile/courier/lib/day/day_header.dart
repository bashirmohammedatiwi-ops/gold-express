import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// العدد الكبير واسمه، أول ما يُقرأ
class BigCount extends StatelessWidget {
  const BigCount(this.count, this.label, {super.key});
  final int count;
  final String label;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Row(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      spacing: 8,
      children: [
        Text(
          formatNumber(count),
          style: Texts.figure.copyWith(fontSize: 50, color: Palette.onHero),
        ),
        Flexible(
          child: Text(label, style: Texts.strong.copyWith(color: Palette.onHero)),
        ),
      ],
    ),
  );
}

/// قائمته هو، من رأس شاشتها
class DayDownload extends StatelessWidget {
  const DayDownload(this.courierId, {super.key});
  final String courierId;

  @override
  Widget build(BuildContext context) =>
      DownloadAction('courier-day', filters: {'courierId': courierId});
}
