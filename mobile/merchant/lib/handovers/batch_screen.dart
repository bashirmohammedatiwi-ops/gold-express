import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import 'handover_data.dart';
import 'pickup_card.dart';
import 'print_labels.dart';
import 'tasks.dart';

void backFromHandovers(BuildContext context) => context.canPop() ? context.pop() : context.go('/');

/// كل مكان له شحناته وموعده، حتى عند تبدّل ترتيب الأماكن بعد التحديث.
class BatchScreen extends ConsumerStatefulWidget {
  const BatchScreen({super.key, this.storeId, this.accountOnly = false});

  final int? storeId;

  /// اختيار الحساب نفسه يختلف عن دخول شاشة التجهيز من دون تحديد مكان.
  final bool accountOnly;

  @override
  ConsumerState<BatchScreen> createState() => _BatchScreenState();
}

class _BatchScreenState extends ConsumerState<BatchScreen> with Submitting {
  late int? _storeId = widget.storeId;
  late bool _chosen = widget.storeId != null || widget.accountOnly;
  OwnPickupTime? _time;

  // إعادة المحاولة لنفس المكان والموعد تستعمل الرقم نفسه فقط.
  final _requests = <(int?, String, PickupPart), String>{};

  @override
  void didUpdateWidget(BatchScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.storeId != oldWidget.storeId || widget.accountOnly != oldWidget.accountOnly) {
      _reset();
    }
  }

  void _reset() {
    _storeId = widget.storeId;
    _chosen = widget.storeId != null || widget.accountOnly;
    _time = null;
    failure = null;
  }

  void _choose(int? storeId) {
    if (isBusy) return;
    setState(() {
      _storeId = storeId;
      _chosen = true;
      _time = null;
      failure = null;
    });
  }

  OwnPickupTime? _available(OwnPickupPlace? place) {
    if (place == null || place.ready == 0 || place.pickup != null) return null;
    return place.times.where((t) => t.day == _time?.day && t.part == _time?.part).firstOrNull;
  }

  Future<void> _ask(OwnPickupPlace place, OwnPickupTime time) async {
    final work = ref.read(handoverWorkProvider);
    if (isBusy ||
        work.isLoading ||
        work.hasError ||
        !ref.read(nowProvider).isMerchantActive ||
        _storeId != place.storeId ||
        work.value?.places.contains(place) != true ||
        countsAt(work.requireValue, place).isNotEmpty ||
        _available(place) != time) {
      return;
    }
    final key = (place.storeId, time.day, time.part);
    final requestId = _requests.putIfAbsent(key, () => const Uuid().v4());
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/pickups', {
        'requestId': requestId,
        'storeId': place.storeId,
        'day': time.day,
        'part': time.part.code,
        'note': null,
      }),
    );
    if (!mounted) return;
    if (isDone) {
      _requests.removeWhere((k, _) => k.$1 == place.storeId);
      setState(() => _time = null);
    }
    refreshHandovers(ref);
  }

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsHandover)) {
      return AppScreen(
        title: 'جاهزة للمندوب',
        onBack: () => backFromHandovers(context),
        children: const [Notice('تجهيز النقل غير متاح لهذا الدور.')],
      );
    }
    ref.listen(workplaceProvider, (_, _) {
      _requests.clear();
      setState(_reset);
    });
    ref.listen(handoverWorkProvider, (_, next) {
      if (next.isLoading || next.hasError || _time == null) return;
      final selected = next.value?.places.where((p) => p.storeId == _storeId).firstOrNull;
      if (selected == null ||
          _available(selected) == null ||
          countsAt(next.requireValue, selected).isNotEmpty) {
        setState(() => _time = null);
      }
    });
    final work = ref.watch(handoverWorkProvider);
    final places = work.hasError
        ? const <OwnPickupPlace>[]
        : work.value?.places ?? const <OwnPickupPlace>[];
    final data = work.hasError ? null : work.value;
    final place = _chosen
        ? places.where((one) => one.storeId == _storeId).firstOrNull
        : places.where((one) => data != null && readyForPickup(data, one)).firstOrNull ??
              places.firstOrNull;
    final counts = data == null || place == null ? const <OwnHandoverRow>[] : countsAt(data, place);
    final active = now.isMerchantActive;
    final time = _available(place);
    final switchable = places.length > 1 || (places.isNotEmpty && place == null);
    final canAsk =
        active &&
        counts.isEmpty &&
        place != null &&
        place.pickup == null &&
        place.ready > 0 &&
        place.times.isNotEmpty;
    return AppScreen(
      title: 'جاهزة للمندوب',
      isBlue: true,
      subtitle: switchable ? 'اختر موقع التجهيز · لكل موقع موعده' : place?.storeName,
      onBack: () => backFromHandovers(context),
      onRefresh: () => ref.refresh(handoverWorkProvider.future),
      below: switchable
          ? IgnorePointer(
              ignoring: isBusy,
              child: ChoiceChips<int?>(
                revealSelection: true,
                options: [
                  for (final one in places)
                    (one.storeId, '${one.storeName ?? 'الحساب'} ${formatNumber(one.ready)}'),
                ],
                chosen: place?.storeId,
                onChoose: _choose,
              ),
            )
          : null,
      footer: [
        if (canAsk)
          AppButton(
            'اطلب المندوب',
            icon: LucideIcons.bike,
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: time == null || work.isLoading ? null : () => _ask(place, time),
          ),
      ],
      children: [
        if (work.hasError && work.hasValue) ...[
          const Notice('تعذّر تحديث مواقع التجهيز. أعد المحاولة قبل طلب المندوب.', tone: Tone.bad),
          AppButton(
            'حاول مرة ثانية',
            kind: ButtonKind.plain,
            onPressed: () => ref.invalidate(handoverWorkProvider),
          ),
        ] else
          Loaded(
            work,
            onRetry: () => ref.invalidate(handoverWorkProvider),
            builder: (_) => place == null
                ? Milestone(
                    places.isEmpty ? 'لا شحنات جاهزة الآن' : 'لم يعد الموقع المحدد متاحاً',
                    stamp: const Stamp(),
                    text: places.isEmpty
                        ? 'تظهر الشحنات هنا بعد إنشائها. اسحب للتحديث.'
                        : 'اختر موقعاً آخر من الأعلى لمتابعة التجهيز.',
                  )
                : Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 14,
                    children: [
                      if (data != null &&
                          (switchable ||
                              place.unprinted > 0 ||
                              place.pickup != null ||
                              counts.isNotEmpty))
                        Notice(
                          'جاهز للنقل في كل المواقع: ${formatNumber(readyToMove(data))}. نحسب الموقع بعد تأكيد طباعة كل ملصقاته، ما لم يكن له موعد أو عدّ ينتظر تأكيدك.',
                        ),
                      if (counts.isNotEmpty) ...[
                        for (final row in counts)
                          AppCard(
                            children: [
                              Text(
                                'عدّ المندوب ${formatNumber(row.count)}، ${row.storeName ?? 'الحساب'}',
                                style: Texts.strong,
                              ),
                              const Text('راجع الكشف أولاً لتعرف ما بقي عندك.', style: Texts.small),
                              AppButton(
                                'راجع العدد',
                                kind: ButtonKind.gold,
                                onPressed: () => context.push('/handovers/${row.id}'),
                              ),
                            ],
                          ),
                      ] else if (place.pickup case final pickup?) ...[
                        AskedPickup(pickup, place.times, key: ValueKey(pickup.id)),
                        AppCard(children: [_Ready(place, mixed: places.length > 1)]),
                      ] else if (!active && place.ready > 0) ...[
                        const Notice('الحساب متوقف. لا يمكن طلب مندوب جديد.', tone: Tone.warn),
                        AppCard(children: [_Ready(place, mixed: places.length > 1)]),
                      ] else if (place.ready > 0)
                        Ticket(
                          stub: _Times(
                            place.times,
                            chosen: time,
                            onChoose: (time) {
                              if (isBusy) return;
                              setState(() {
                                _chosen = true;
                                _storeId = place.storeId;
                                _time = time;
                                failure = null;
                              });
                            },
                          ),
                          children: [_Ready(place, mixed: places.length > 1)],
                        )
                      else
                        Milestone(
                          'لا شحنات جاهزة الآن',
                          stamp: const Stamp(),
                          text: place.heldBack > 0
                              ? 'مؤجلة في هذا الموقع: ${formatNumber(place.heldBack)}. لا تدخل في عدّ المندوب.'
                              : null,
                        ),
                      if (place.ready > 0 && counts.isEmpty)
                        AppButton(
                          'عدّها بالكاميرا',
                          icon: LucideIcons.scanBarcode,
                          kind: ButtonKind.plain,
                          onPressed: () => context.push(
                            place.storeId == null
                                ? '/batch/count'
                                : '/batch/count?store=${place.storeId}',
                          ),
                        ),
                    ],
                  ),
          ),
        ?failureNotice,
      ],
    );
  }
}

class _Ready extends StatelessWidget {
  const _Ready(this.place, {required this.mixed});
  final OwnPickupPlace place;
  final bool mixed;

  @override
  Widget build(BuildContext context) {
    final name = place.storeName ?? 'الحساب';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        if (mixed) Text(name, style: Texts.title),
        MergeSemantics(
          child: Wrap(
            spacing: 12,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                formatNumber(place.ready),
                style: Texts.figure.copyWith(fontSize: 40, height: 1.1),
              ),
              const Text('جاهزة للاستلام', style: Texts.strong),
            ],
          ),
        ),
        if (place.ready > 0) ...[
          Text(
            'مؤكدة الطباعة: ${formatNumber(place.ready - place.unprinted)} من ${formatNumber(place.ready)}',
            style: Texts.small,
          ),
          if (place.unprinted > 0)
            Text('بانتظار الطباعة: ${formatNumber(place.unprinted)}', style: Texts.strong),
        ],
        if (place.heldBack > 0)
          Text('مؤجلة خارج العدد: ${formatNumber(place.heldBack)}', style: Texts.small),
        if (place.ready > 0)
          if (place.storeId == null && mixed)
            const Text('اطبع كل ملصق من تفاصيل شحنته حتى لا تختلط المتاجر.', style: Texts.small)
          else
            PrintLabels({'storeId': place.storeId}, storeName: name, key: ValueKey(place.storeId)),
      ],
    );
  }
}

class _Times extends StatelessWidget {
  const _Times(this.times, {required this.chosen, required this.onChoose});
  final List<OwnPickupTime> times;
  final OwnPickupTime? chosen;
  final ValueChanged<OwnPickupTime> onChoose;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 8,
    children: [
      if (times.isEmpty)
        const Text('لا مواعيد متاحة الآن. اسحب للتحديث لاحقاً.', style: Texts.strong)
      else ...[
        const Text('متى نأخذها؟', style: Texts.strong),
        TimeRows(times, chosen: chosen, onChoose: onChoose),
      ],
    ],
  );
}
