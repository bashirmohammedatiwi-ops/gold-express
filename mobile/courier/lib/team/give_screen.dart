import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import '../scan/choose_among.dart';
import '../store/kept_lists.dart';

/// يعطي من يعمل معه حياً كاملاً بضغطة، أو يمسح ما في يده. لا ينتقل شيء قبل الزر الأخير.
/// العهدة تنتقل في السيرفر، فتحتاج إنترنت. وما اختاره يبقى إذا انقطع
class GiveScreen extends ConsumerStatefulWidget {
  const GiveScreen(this.courierId, {super.key});
  final String courierId;

  @override
  ConsumerState<GiveScreen> createState() => _GiveScreenState();
}

class _GiveScreenState extends ConsumerState<GiveScreen> with Submitting {
  final _chosen = <String>{};
  bool _isScanning = false;

  /// ما ينتظر رد تاجره يبقى مع من سأل
  List<WorkStop> get _mine => [
    for (final stop in ref.watch(workDayProvider)?.toVisit ?? const <WorkStop>[])
      if (!stop.isAsked) stop,
  ];

  void _toggle(List<WorkStop> stops) => setState(() {
    final numbers = stops.map((stop) => stop.number);
    _chosen.containsAll(numbers) ? _chosen.removeAll(numbers) : _chosen.addAll(numbers);
  });

  Future<String> _scan(String written) async {
    final code = normalizeCode(written);
    final found = ref.read(workDayProvider)?.scanned(code) ?? const <WorkStop>[];
    final mine = found.where((stop) => stop.state == StopState.toVisit && !stop.isAsked).toList();
    if (mine.length > 1) throw chooseAmong(mine);
    if (mine.isEmpty) {
      throw ApiFailure(
        404,
        'not_found',
        found.isEmpty ? '$code ليست معك' : '${found.first.name}: لا تُعطى بعد أن سُجل عليها شيء',
      );
    }
    final WorkStop(:number, :name) = mine.single;
    final isNew = _chosen.add(number);
    setState(() {});
    return isNew ? 'أُضيفت: $name' : 'مضافة من قبل: $name';
  }

  Future<void> _give(CourierTeamMember to, List<String> numbers) async {
    var moved = 0;
    final isGiven = await submit(() async {
      for (var at = 0; at < numbers.length; at += givenAtOnce) {
        final sent = await ref.read(apiProvider).post('/courier-app/team/give', {
          'courierId': to.courierId,
          'numbers': numbers.skip(at).take(givenAtOnce).toList(),
        });
        moved += GivenToTeam.fromJson(sent).moved;
      }
    });
    if (!mounted) return;
    await ref.read(daySyncProvider.notifier).now();
    if (!isGiven || !mounted) return;
    showToast(context, 'صارت مع ${to.courierName}: ${countParcels(moved)}. يوافق عليها من هاتفه');
    context.go('/account/team');
  }

  @override
  Widget build(BuildContext context) {
    final to = ref
        .watch(teamProvider)
        .value
        .members
        .where((one) => one.courierId == widget.courierId)
        .firstOrNull;
    final mine = _mine;
    // ما خرج من قائمته أثناء الاختيار يخرج منها هنا
    final chosen = mine.where((stop) => _chosen.contains(stop.number)).toList();
    return AppScreen(
      title: to == null ? 'لم يعد يعمل معك' : 'أعطِ ${to.courierName}',
      subtitle: 'اختر الحي، أو امسح ما تعطيه',
      onBack: () => context.go('/account/team'),
      footer: [
        ?failureNotice,
        if (to != null)
          AppButton(
            chosen.isEmpty
                ? 'اختر ما تعطيه'
                : 'أعطه ${chosen.length == 2 ? 'شحنتين' : countParcels(chosen.length)}',
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: chosen.isEmpty
                ? null
                : () => _give(to, [for (final stop in chosen) stop.number]),
          ),
      ],
      children: [
        if (mine.isEmpty) const Notice('لم يبق معك ما تعطيه.'),
        if (_isScanning)
          LabelReader(
            hint: 'امسح ملصق كل شحنة تعطيها له. لا تنتقل قبل أن تضغط الزر.',
            onRead: _scan,
          )
        else if (mine.isNotEmpty)
          AppButton(
            'امسح ما في يدك',
            icon: LucideIcons.scanBarcode,
            kind: ButtonKind.plain,
            onPressed: () => setState(() => _isScanning = true),
          ),
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 9,
          children: [
            for (final (area, stops) in _areas(mine))
              ChoiceRow(
                area,
                note: _countOf(stops),
                isChosen: stops.any((stop) => _chosen.contains(stop.number)),
                onTap: () => _toggle(stops),
              ),
          ],
        ),
        if (chosen.isNotEmpty)
          AppCard.rows([
            for (final stop in chosen)
              LineRow(
                title: stop.name,
                note: stop.area,
                aside: AppButton(
                  'أزلها',
                  kind: ButtonKind.quiet,
                  isSmall: true,
                  onPressed: () => _toggle([stop]),
                ),
              ),
          ]),
      ],
    );
  }

  String _countOf(List<WorkStop> stops) {
    final chosen = stops.where((stop) => _chosen.contains(stop.number)).length;
    final all = countParcels(stops.length);
    return chosen == 0 || chosen == stops.length ? all : 'اخترت $chosen من ${stops.length}';
  }

  static List<(String, List<WorkStop>)> _areas(List<WorkStop> stops) {
    final areas = <String, List<WorkStop>>{};
    for (final stop in stops) {
      areas.putIfAbsent(stop.area, () => []).add(stop);
    }
    return [for (final MapEntry(:key, :value) in areas.entries) (key, value)];
  }
}
