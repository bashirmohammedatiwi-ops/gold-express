import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart' show Value;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../day/day_header.dart';
import '../day/day_sync.dart';
import '../day/work_day.dart';
import '../help/which_stop.dart';
import '../store/phone_store.dart';
import 'open_price_card.dart';

/// كل شحنة معه: مسحها فتبقى، أو تعود إلى المخزن، أو لا يجدها
class ParcelsStep extends ConsumerStatefulWidget {
  const ParcelsStep(this.day, {super.key});
  final WorkDay day;

  @override
  ConsumerState<ParcelsStep> createState() => _ParcelsStepState();
}

class _ParcelsStepState extends ConsumerState<ParcelsStep> with Submitting {
  WorkDay get _day => widget.day;

  Future<void> _change(Future<void> Function(Api api) call) async {
    await submit(() => call(ref.read(apiProvider)));
    if (mounted) await ref.read(daySyncProvider.notifier).now();
  }

  Future<void> _reportMissing() async {
    final number = await showSheet<String>(
      context,
      title: 'أي شحنة لا تجدها؟',
      child: WhichStop(_day.toShow),
    );
    if (number == null) return;
    await _change(
      (api) => api.post('/shipments/$number/operations', {
        'requestId': const Uuid().v4(),
        'operation': 'report_missing',
        'note': 'لم يجدها المندوب في إقفال يومه',
      }),
    );
  }

  /// ما لم يصله لا يُحسب زيارة، ولا ما وافق عليه التاجر ولم يعد إليه.
  /// تُسجل في الهاتف كبقية النتائج، ومعها «تراجع»
  Future<void> _stays(Iterable<WorkStop> stops) async {
    final store = ref.read(storeProvider);
    for (final stop in stops) {
      final isVisit = stop.isPriceOpen && !stop.isPromised;
      await store.record(
        ResultsCompanion.insert(
          requestId: '',
          courierId: _day.server.courierId,
          number: stop.number,
          recipientName: Value(stop.name),
          result: isVisit ? CourierResult.failAttempt : CourierResult.notReached,
          reason: Value(isVisit ? FailureReason.priceDifference : null),
          at: clock.now(),
          knownAt: _day.server.at,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final WorkDay(:unanswered, :unsent, :toShow, :shown, :toReturn) = _day;
    final priced = unanswered.where((stop) => stop.isPriceOpen).toList();
    final unvisited = unanswered.where((stop) => !stop.isPriceOpen).toList();
    final missing = _day.server.missing;
    final isReady = unanswered.isEmpty && unsent == 0;
    return AppScreen(
      title: 'إقفال اليوم',
      subtitle: '1 من 2: الشحنات',
      onBack: () => context.go('/account'),
      actions: [DayDownload(widget.day.server.courierId)],
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        ?failureNotice,
        if (isReady && toShow.isNotEmpty) ...[
          AppButton(
            'امسح (${shown.length} من ${shown.length + toShow.length})',
            kind: ButtonKind.gold,
            icon: LucideIcons.scanBarcode,
            onPressed: () => context.go('/closing/scan'),
          ),
          AppButton(
            'لا أجد واحدة',
            kind: ButtonKind.plain,
            isBusy: isBusy,
            onPressed: _reportMissing,
          ),
        ],
      ],
      children: [
        if (unanswered.isNotEmpty) ...[
          for (final stop in priced) OpenPriceCard(stop, onStays: () => _stays([stop])),
          if (unvisited.isNotEmpty) _Unanswered(unvisited, onNotReached: () => _stays(unvisited)),
        ] else if (unsent > 0)
          AppCard(
            tone: CardTone.waiting,
            children: [
              Text('$unsent من نتائجك لم تصل السيرفر بعد', style: Texts.strong),
              const Text('تُرسل وحدها عندما يعود الإنترنت، ثم يبدأ المسح.'),
            ],
          )
        else
          _Summary(toShow: toShow.length, shown: shown.length, toReturn: toReturn.length),
        if (_day.server.errands case final errands
            when errands.taken > 0 || errands.counts.isNotEmpty)
          AppCard(
            tone: CardTone.waiting,
            children: [
              const Text('أكمل عملك مع التجار أولاً', style: Texts.strong),
              if (errands.taken > 0) Text('معك ${errands.taken} من التجار. سلّمها لموظف المخزن.'),
              if (errands.counts.isNotEmpty)
                const Text('عدّ أو راجع لم يؤكده التاجر. افتحه وأنهه.'),
              AppButton(
                'افتح التجار',
                kind: ButtonKind.plain,
                onPressed: () => context.go('/merchants'),
              ),
            ],
          ),
        for (final one in missing)
          AppCard(
            tone: CardTone.waiting,
            children: [
              Text('لم تجد شحنة ${one.recipientName ?? one.number}', style: Texts.strong),
              const Text('فُتحت لها قضية ويعرف بها المشرف. إذا وجدتها امسحها.'),
              AppButton(
                'وجدتها',
                kind: ButtonKind.plain,
                onPressed: () => context.go('/closing/scan'),
              ),
            ],
          ),
        if (shown.isNotEmpty)
          AppCard.rows([
            for (final stop in shown)
              LineRow(
                mark: const Dot(Tone.good),
                title: stop.name,
                note: stop.resultText,
                aside: AppButton(
                  'أعدها',
                  kind: ButtonKind.quiet,
                  isSmall: true,
                  onPressed: () =>
                      _change((api) => api.delete('/courier-app/shown/${stop.number}')),
                ),
              ),
          ]),
        if (toReturn.isNotEmpty)
          AppCard(
            children: [
              Text('${toReturn.length} تعود للمخزن', style: Texts.title),
              for (final stop in toReturn)
                LineRow(
                  mark: const Dot(Tone.warn),
                  title: stop.name,
                  note: stop.stop.returnReason?.label,
                ),
              const Text('سلّمها لموظف المخزن، وهو يمسحها.', style: Texts.small),
            ],
          ),
        if (isReady && toShow.isNotEmpty)
          Text(
            'ما لا تريد إبقاءه معك لا تمسحه، وسلّمه لموظف المخزن.',
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
      ],
    );
  }
}

/// أول ما يُقرأ: كم بقي عليه، أو أن دوره انتهى
class _Summary extends StatelessWidget {
  const _Summary({required this.toShow, required this.shown, required this.toReturn});
  final int toShow;
  final int shown;
  final int toReturn;

  @override
  Widget build(BuildContext context) {
    final isDone = toShow == 0;
    final waits = toReturn > 0
        ? 'سلّم ما يعود لموظف المخزن أولاً.'
        : 'المشرف يعدّها أمامك ويؤكد، ثم تسلّم نقدك.';
    return MergeSemantics(
      child: AppCard(
        tone: isDone ? CardTone.good : CardTone.plain,
        spacing: 2,
        children: [
          if (isDone)
            Icon(LucideIcons.check, size: 54, color: context.palette.good)
          else
            Text(
              formatNumber(toShow),
              textAlign: TextAlign.center,
              style: Texts.figure.copyWith(fontSize: 54),
            ),
          Text(
            isDone ? (shown == 0 ? 'لا يبقى معك شيء' : '$shown تبقى معك') : 'امسح ما يبقى معك',
            textAlign: TextAlign.center,
            style: Texts.strong,
          ),
          if (isDone) Text(waits, textAlign: TextAlign.center),
        ],
      ),
    );
  }
}

/// لا إقفال قبل أن تُعرف نتيجة كل شحنة
class _Unanswered extends StatelessWidget {
  const _Unanswered(this.stops, {required this.onNotReached});
  final List<WorkStop> stops;
  final VoidCallback onNotReached;

  @override
  Widget build(BuildContext context) => AppCard(
    tone: CardTone.waiting,
    children: [
      Text('${stops.length} بلا نتيجة اليوم', style: Texts.strong),
      for (final stop in stops)
        LineRow(title: stop.name, note: stop.area, onTap: () => context.go('/day/${stop.number}')),
      const Text('إذا زرتها افتحها وسجّل ما حدث. وما لم تزره لا يُحسب زيارة.'),
      AppButton(
        switch (stops.length) {
          1 => 'لم أصل إليها',
          2 => 'لم أصل إلى الاثنتين',
          final count => 'لم أصل إلى الـ$count كلها',
        },
        kind: ButtonKind.brand,
        onPressed: onNotReached,
      ),
    ],
  );
}
