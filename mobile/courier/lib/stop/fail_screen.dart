import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/stop_rows.dart';
import '../day/work_day.dart';
import 'fail_group.dart';
import 'record.dart';

/// ستة مربعات: أولها يُسأل بعده، والعنوان الخطأ يُسجل، والسعر والتلف لهما شاشتهما
class FailScreen extends ConsumerStatefulWidget {
  const FailScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<FailScreen> createState() => _FailScreenState();
}

class _FailScreenState extends ConsumerState<FailScreen> with Recording {
  void _open(String path) => context.go('/day/${widget.number}/$path');

  @override
  Widget build(BuildContext context) => OfStop(
    widget.number,
    builder: (context, day, stop) => AppScreen(
      title: 'لماذا لم تُسلَّم؟',
      subtitle: '${stop.name}، ${moneyText(stop.amount)}',
      onBack: () => backToStop(context, ref, stop.number),
      fills: true,
      children: [
        for (final pair in _tiles(stop))
          Expanded(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [for (final tile in pair) Expanded(child: tile)],
            ),
          ),
        Text(
          'لم تزر العنوان؟ ارجع. الذي لم تصله يظهر وحده في الإقفال.',
          style: Texts.body.copyWith(color: context.palette.muted),
        ),
      ],
    ),
  );

  List<List<Widget>> _tiles(WorkStop stop) {
    Widget group(FailGroup group, String label, IconData icon, Tone tone) =>
        ChoiceTile(label, icon: icon, tone: tone, onTap: () => _open('fail/${group.path}'));
    return [
      [
        group(FailGroup.noAnswer, 'لا يرد أو غير موجود', LucideIcons.phoneMissed, Tone.warn),
        group(FailGroup.date, 'يريد موعداً', LucideIcons.calendarClock, Tone.neutral),
      ],
      [
        group(FailGroup.refuses, 'لا يريدها', LucideIcons.circleX, Tone.bad),
        ChoiceTile(
          'العنوان خطأ',
          icon: LucideIcons.mapPinOff,
          tone: Tone.warn,
          onTap: () =>
              record(stop, CourierResult.failAttempt, reason: FailureReason.addressProblem),
        ),
      ],
      [
        ChoiceTile('السعر مختلف', icon: LucideIcons.badgePercent, onTap: () => _open('amount')),
        ChoiceTile(
          'فيها مشكلة',
          icon: LucideIcons.packageX,
          tone: Tone.bad,
          onTap: () => _open('flaw'),
        ),
      ],
    ];
  }
}
