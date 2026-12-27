import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/stop_rows.dart';
import 'choice_tiles.dart';
import 'fail_group.dart';
import 'record.dart';

/// ستة مربعات: أربعة يُسأل بعدها، والسعر والتلف لهما شاشتهما. الاختيار هنا لا يسجل شيئاً
class FailScreen extends ConsumerWidget {
  const FailScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) => OfStop(
    number,
    builder: (context, day, stop) => AppScreen(
      title: 'لماذا لم تُسلَّم؟',
      subtitle: '${stop.name}، ${moneyText(stop.amount)}',
      onBack: () => backToStop(context, ref, stop.number),
      fills: true,
      children: [
        ...choiceTiles(_tiles(context)),
        Text(
          'لم تزر العنوان؟ ارجع. الذي لم تصله يظهر وحده في الإقفال.',
          style: Texts.body.copyWith(color: context.palette.muted),
        ),
      ],
    ),
  );

  List<Widget> _tiles(BuildContext context) {
    ChoiceTile tile(String label, String path, IconData icon, [Tone tone = Tone.neutral]) =>
        ChoiceTile(label, icon: icon, tone: tone, onTap: () => context.go('/day/$number/$path'));
    String of(FailGroup group) => 'fail/${group.path}';
    return [
      tile('لا يرد أو غير موجود', of(FailGroup.noAnswer), LucideIcons.phoneMissed, Tone.warn),
      tile('يريد موعداً', of(FailGroup.date), LucideIcons.calendarClock),
      tile('لا يريدها', of(FailGroup.refuses), LucideIcons.circleX, Tone.bad),
      tile('العنوان خطأ', of(FailGroup.address), LucideIcons.mapPinOff, Tone.warn),
      tile('السعر مختلف', 'amount', LucideIcons.badgePercent),
      tile('فيها مشكلة', 'flaw', LucideIcons.packageX, Tone.bad),
    ];
  }
}
