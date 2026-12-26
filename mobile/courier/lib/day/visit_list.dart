import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../location.dart';
import '../merchants/errands.dart';
import 'day_header.dart';
import 'day_sync.dart';
import 'stop_rows.dart';
import 'waiting_cards.dart';
import 'work_day.dart';

/// قائمة اليوم حسب الحي، وزر واحد للتالي
class VisitList extends ConsumerStatefulWidget {
  const VisitList(this.day, {super.key});
  final WorkDay day;

  @override
  ConsumerState<VisitList> createState() => _VisitListState();
}

class _VisitListState extends ConsumerState<VisitList> {
  /// null قبل أن يختار هو: أول حي
  String? _area;

  @override
  Widget build(BuildContext context) {
    final day = widget.day;
    final areas = <String, List<WorkStop>>{};
    for (final stop in day.toVisit.where((stop) => !stop.isAsked)) {
      areas.putIfAbsent(stop.area, () => []).add(stop);
    }
    final open = areas.containsKey(_area) ? _area : areas.keys.firstOrNull;
    final next = day.nextAfter(open ?? '');
    return AppScreen(
      title: 'قائمة اليوم',
      heading: _Head(day),
      actions: [DayDownload(day.server.courierId)],
      below: _Progress(
        delivered: day.delivered,
        notDelivered: day.notDelivered,
        left: day.toVisit.length,
      ),
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        if (next != null)
          AppButton(
            'التالي: ${next.name}',
            kind: ButtonKind.gold,
            icon: LucideIcons.navigation,
            onPressed: () => context.go('/day/${next.number}'),
          )
        else if (day.toVisit.isEmpty)
          AppButton(
            'إلى إقفال اليوم',
            kind: ButtonKind.gold,
            icon: LucideIcons.moon,
            onPressed: () => context.go('/closing'),
          ),
      ],
      children: [
        ...waitingCards(day, isLocationBlocked: ref.watch(locationBlockedProvider).value ?? false),
        ErrandsCard(day.server.errands),
        for (final MapEntry(key: name, value: stops) in areas.entries)
          AreaCard(
            name,
            stops: stops,
            isOpen: name == open,
            onOpen: () => setState(() => _area = name),
            maxVisits: day.server.maxVisits,
            next: next?.number,
          ),
        if (day.toVisit.isEmpty)
          const AppCard(
            children: [
              Text('انتهت قائمتك', style: Texts.strong),
              Text('ارجع إلى الفرع لتسليم النقد وما يبقى.'),
            ],
          ),
        for (final (title, state) in const [
          ('سُجلت نتيجتها', StopState.visited),
          ('تعود للمخزن', StopState.returning),
          ('موعدها يوم آخر', StopState.later),
        ])
          if (day.inState(state) case final stops when stops.isNotEmpty)
            Disclosure('$title (${stops.length})', children: [VisitedRows(stops)]),
      ],
    );
  }
}

class _Head extends StatelessWidget {
  const _Head(this.day);
  final WorkDay day;

  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.spaceBetween,
    crossAxisAlignment: WrapCrossAlignment.center,
    spacing: 16,
    children: [
      BigCount(day.toVisit.length, 'لم تصلها بعد'),
      MergeSemantics(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('النقد معك', style: Texts.small.copyWith(color: Palette.onHeroMuted)),
            Text(
              formatNumber(day.cash),
              style: Texts.figure.copyWith(fontSize: 22, color: Palette.onHero),
            ),
          ],
        ),
      ),
    ],
  );
}

/// كم أنجز من يومه، بخط واحد وتحته الكلام نفسه
class _Progress extends StatelessWidget {
  const _Progress({required this.delivered, required this.notDelivered, required this.left});
  final int delivered;
  final int notDelivered;
  final int left;

  static const _failed = Color(0xFFFF9E7A);

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    spacing: 6,
    children: [
      ExcludeSemantics(
        child: SizedBox(
          height: 10,
          child: Row(
            spacing: 3,
            children: [
              for (final (count, color) in [
                (delivered, Palette.onHero),
                (notDelivered, _failed),
                (left, Palette.onHero.withValues(alpha: 0.25)),
              ])
                if (count > 0)
                  Expanded(
                    flex: count,
                    child: ColoredBox(color: color, child: const SizedBox.expand()),
                  ),
            ],
          ),
        ),
      ),
      Text(
        'سُلّمت $delivered، لم تُسلَّم $notDelivered',
        style: Texts.small.copyWith(color: Palette.onHeroMuted),
      ),
    ],
  );
}
