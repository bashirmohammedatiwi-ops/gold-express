import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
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

/// النقد معه. الزبون يقف أمام الشاشة نفسها، فلا يظهر الرقم إلا بضغطة ثم يختفي وحده
class CashPeek extends StatefulWidget {
  const CashPeek(this.cash, {super.key});
  final int cash;

  @override
  State<CashPeek> createState() => _CashPeekState();
}

class _CashPeekState extends State<CashPeek> {
  static const _shown = Duration(seconds: 5);
  Timer? _hiding;

  void _press() {
    final isShown = _hiding != null;
    _hiding?.cancel();
    setState(() => _hiding = isShown ? null : Timer(_shown, _hide));
  }

  void _hide() => setState(() => _hiding = null);

  @override
  void dispose() {
    _hiding?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: true,
      child: InkWell(
        borderRadius: context.shape.control,
        onTap: _press,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 48, minWidth: 74),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(
                'معك نقداً',
                style: Texts.small.copyWith(color: Palette.onHeroMuted, height: 1.3),
              ),
              if (_hiding == null)
                Text(
                  '•••••',
                  semanticsLabel: 'اضغط ليظهر',
                  style: Texts.title.copyWith(fontSize: 20, height: 1.3, color: Palette.onHero),
                )
              else
                Text(
                  formatNumber(widget.cash),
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
