import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'work_day.dart';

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

/// أين وصل من يومه، بالكلام
extension DayInWords on WorkDay {
  int get visited => delivered + notDelivered;
  int get total => visited + toVisit.length;

  String get leftOfAll => 'بقي ${toVisit.length} من $total';
  String get soFar => visited == 0 ? 'لم تبدأ بعد' : 'سلّمت $delivered، ولم تُسلَّم $notDelivered';
}

/// النقد معه في رأس الشاشة، ويفتح حسابه
class CashAction extends StatelessWidget {
  const CashAction(this.cash, {super.key});
  final int cash;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      borderRadius: context.shape.control,
      onTap: () => context.go('/account'),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 48),
        child: MergeSemantics(
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                'معك نقداً',
                style: Texts.small.copyWith(color: Palette.onHeroMuted, height: 1.3),
              ),
              Text(
                formatNumber(cash),
                style: Texts.title.copyWith(fontSize: 20, height: 1.3, color: Palette.onHero),
              ),
            ],
          ),
        ),
      ),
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
