import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../notices/notice_bell.dart';
import 'day_figures.dart';
import 'day_header.dart';
import 'day_sync.dart';
import 'waiting_cards.dart';
import 'work_day.dart';

/// لا زبون أمامه الآن: انتهى دربه، أو بقي ما ينتظر جواباً
class RoadEnd extends ConsumerWidget {
  const RoadEnd(this.day, {super.key});
  final WorkDay day;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isOver = day.toVisit.isEmpty;
    final back = day.inState(StopState.returning).length;
    return AppScreen(
      title: isOver ? 'انتهى دربك' : 'ما بقي ينتظر جواباً',
      subtitle: day.soFar,
      isBlue: true,
      actions: [
        const NoticeBell(),
        HeaderAction(LucideIcons.listOrdered, 'درب اليوم', () => context.go('/day/road')),
      ],
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        if (isOver)
          AppButton(
            'أنهِ يومك',
            kind: ButtonKind.gold,
            icon: LucideIcons.moon,
            onPressed: () => context.go('/day/closing'),
          ),
      ],
      children: [
        ...waitingCards(context, ref, day),
        if (isOver)
          Ticket(
            stub: StubAmount('النقد معك', formatNumber(day.cash)),
            children: [
              Text('سلّمت اليوم', style: Texts.body.copyWith(color: context.palette.muted)),
              HugeCount(day.delivered, 'من ${day.visited}'),
              const SizedBox(height: 10),
              CountPair((day.stops.length - back, 'تبقى معك'), (back, 'تعود للمخزن')),
            ],
          ),
        if (isOver)
          const Text(
            'ارجع إلى الفرع لتسليم النقد وما يبقى.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Palette.onHeroMuted),
          ),
      ],
    );
  }
}
