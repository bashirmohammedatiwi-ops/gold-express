import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/stop_rows.dart';
import '../store/kept_lists.dart';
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
        ...choiceTiles(_tiles(context, ref.watch(reasonsProvider).value ?? const [])),
        Text(
          'لم تزر العنوان؟ ارجع. الذي لم تصله يظهر وحده عند إنهاء يومك.',
          style: Texts.body.copyWith(color: context.palette.muted),
        ),
      ],
    ),
  );

  /// ما أخفت الإدارة كل أسبابه يختفي مربعه
  List<Widget> _tiles(BuildContext context, List<CourierReason> known) {
    ChoiceTile tile(String label, String path, IconData icon, [Tone tone = Tone.neutral]) =>
        ChoiceTile(label, icon: icon, tone: tone, onTap: () => context.go('/day/$number/$path'));
    Widget? of(FailGroup group, String label, IconData icon, [Tone tone = Tone.neutral]) =>
        group != FailGroup.date && group.choices(known).isEmpty
        ? null
        : tile(label, 'fail/${group.path}', icon, tone);
    return [
      ?of(FailGroup.noAnswer, 'لا يرد أو غير موجود', LucideIcons.phoneMissed, Tone.warn),
      ?of(FailGroup.date, 'يريد موعداً', LucideIcons.calendarClock),
      ?of(FailGroup.refuses, 'لا يريدها', LucideIcons.circleX, Tone.bad),
      ?of(FailGroup.address, 'العنوان خطأ', LucideIcons.mapPinOff, Tone.warn),
      tile('السعر مختلف', 'amount', LucideIcons.badgePercent),
      tile('فيها مشكلة', 'flaw', LucideIcons.packageX, Tone.bad),
    ];
  }
}
