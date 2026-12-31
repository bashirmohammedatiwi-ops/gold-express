import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../notices/notice_bell.dart';
import '../store/kept_lists.dart';
import 'current_stop.dart';
import 'day_header.dart';
import 'day_sync.dart';
import 'road_rows.dart';
import 'waiting_cards.dart';
import 'work_day.dart';

/// يومه كله كطريق: ما لم يصله حسب الحي، وما سُجل، وما موعده يوم آخر
class RoadScreen extends ConsumerStatefulWidget {
  const RoadScreen({super.key});

  @override
  ConsumerState<RoadScreen> createState() => _RoadScreenState();
}

class _RoadScreenState extends ConsumerState<RoadScreen> {
  StopState _shown = StopState.toVisit;

  /// null قبل أن يختار هو: حي الزبون الذي أمامه
  String? _area;

  static const _parts = [
    ('لم أصلها', StopState.toVisit),
    ('سُجلت', StopState.visited),
    ('تعود للمخزن', StopState.returning),
    ('موعدها يوم آخر', StopState.later),
  ];

  @override
  Widget build(BuildContext context) {
    final day = ref.watch(workDayProvider);
    if (day == null) return const SizedBox.shrink();
    final current = ref.watch(currentStopProvider);
    return AppScreen(
      title: 'درب اليوم',
      subtitle: day.leftOfAll,
      onBack: () => context.go('/day'),
      actions: [const NoticeBell(), DayDownload(day.server.courierId)],
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        if (current != null)
          AppButton(
            'التالي: ${current.name}',
            icon: LucideIcons.navigation,
            onPressed: () => context.go('/day'),
          ),
      ],
      children: [
        ...waitingCards(context, ref, day),
        _Parts(
          [
            for (final (label, state) in _parts)
              if (state == StopState.toVisit || day.inState(state).isNotEmpty)
                (state, label, day.inState(state).length),
          ],
          shown: _shown,
          onShow: (state) => setState(() => _shown = state),
        ),
        if (_shown == StopState.toVisit) ...[
          ..._toVisit(day, current),
          if (day.toVisit.isNotEmpty && ref.watch(teamProvider).value.members.isNotEmpty)
            AppButton(
              'أعطِ من يعمل معي',
              icon: LucideIcons.users,
              kind: ButtonKind.plain,
              onPressed: () => context.go('/account/team'),
            ),
        ] else
          VisitedRoad(day.inState(_shown)),
      ],
    );
  }

  List<Widget> _toVisit(WorkDay day, WorkStop? current) {
    final areas = <String, List<WorkStop>>{};
    // ما ينتظر رد التاجر بطاقته فوق الدرب
    for (final stop in day.toVisit.where((stop) => !stop.isAsked)) {
      areas.putIfAbsent(stop.area, () => []).add(stop);
    }
    if (areas.isEmpty) {
      return [Notice(day.toVisit.isEmpty ? 'وصلت إلى كل زبائنك.' : 'الباقي ينتظر رد التاجر.')];
    }
    final open = [_area, current?.area, areas.keys.first].firstWhere(areas.containsKey);
    return [
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final MapEntry(key: name, value: stops) in areas.entries) ...[
            AreaRow(
              name,
              count: stops.length,
              isOpen: name == open,
              onOpen: () => setState(() => _area = name),
            ),
            if (name == open)
              for (final (index, stop) in stops.indexed)
                RoadRow(
                  stop,
                  isCurrent: stop.number == current?.number,
                  isBent: index.isOdd,
                  maxVisits: day.server.maxVisits,
                  highValueFrom: day.server.highValueFrom,
                ),
          ],
        ],
      ),
    ];
  }
}

/// أقسام الدرب، وعدد كل قسم بجانب اسمه
class _Parts extends StatelessWidget {
  const _Parts(this.parts, {required this.shown, required this.onShow});
  final List<(StopState, String, int)> parts;
  final StopState shown;
  final ValueChanged<StopState> onShow;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        for (final (state, label, count) in parts)
          MergeSemantics(
            child: Semantics(
              button: true,
              selected: state == shown,
              child: Material(
                color: state == shown ? palette.brand : palette.wash,
                borderRadius: Shape.control,
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => onShow(state),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(minHeight: 48),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                      child: Text(
                        '$label $count',
                        style: Texts.body.copyWith(
                          fontWeight: FontWeight.w600,
                          color: state == shown ? Palette.onHero : palette.ink,
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
