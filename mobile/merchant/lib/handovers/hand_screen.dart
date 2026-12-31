import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../printing/print_screen.dart';
import '../scan/paper_screen.dart';
import '../session/me.dart';
import '../shipments/shipment_data.dart';
import '../tabs.dart';
import 'blank_labels.dart';
import 'hand_orders.dart';
import 'hand_returns.dart';
import 'handover_data.dart';
import 'packing_card.dart';
import 'tasks.dart';

void backFromHandovers(BuildContext context) =>
    context.canPop() ? context.pop() : context.go(Section.hand.path);

/// قسم «للمندوب»: ما يسلّمه له وما يستلمه منه، بثلاث خطوات مرقمة. اطبع، ثم اطلبه، ثم أكّد
/// العدد. كل متجر له طلباته وموعده، فلا يُطلب مندوب لمكان وهو يقصد غيره
class HandScreen extends ConsumerStatefulWidget {
  const HandScreen({super.key, this.storeId, this.accountOnly = false});
  final int? storeId;

  /// ما ليس لمتجر بعينه، ويختلف عن فتح القسم من دون تحديد مكان
  final bool accountOnly;

  @override
  ConsumerState<HandScreen> createState() => _HandScreenState();
}

class _HandScreenState extends ConsumerState<HandScreen> with Submitting {
  late int? _storeId = widget.storeId;
  late bool _chosen = widget.storeId != null || widget.accountOnly;
  OwnPickupTime? _time;

  // إعادة المحاولة لنفس المكان والموعد تستعمل الرقم نفسه فقط.
  final _requests = <(int?, String, PickupPart), String>{};

  @override
  void didUpdateWidget(HandScreen oldWidget) {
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

  /// ما اختاره إذا بقي معروضاً. والأقرب مختار من البداية، فيكفيه أن يضغط «اطلب المندوب»
  OwnPickupTime? _timeAt(OwnPickupPlace place) {
    if (place.ready == 0 || place.pickup != null) return null;
    final chosen = _time;
    return chosen == null
        ? place.times.firstOrNull
        : place.times.where((t) => t.day == chosen.day && t.part == chosen.part).firstOrNull;
  }

  Future<void> _ask(OwnPickupPlace place, OwnPickupTime time) async {
    final work = ref.read(handoverWorkProvider);
    if (isBusy ||
        work.isLoading ||
        work.hasError ||
        !ref.read(nowProvider).isMerchantActive ||
        work.value?.places.contains(place) != true ||
        countsAt(work.requireValue, place).isNotEmpty ||
        _timeAt(place) != time) {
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
      showToast(
        context,
        place.unprinted == 0
            ? 'طلبت المندوب، وكل شيء جاهز'
            : 'طلبت المندوب. اطبع الملصقات قبل أن يصل',
      );
    }
    refreshHandovers(ref);
  }

  Future<void> _change(Future<void> Function(Api) run, String done) async {
    final isDone = await submit(() => run(ref.read(apiProvider)));
    if (!mounted) return;
    refreshHandovers(ref);
    if (isDone) showToast(context, done);
  }

  Future<void> _move(OwnPickup pickup, List<OwnPickupTime> times) async {
    final time = await showSheet<OwnPickupTime>(
      context,
      title: 'متى يأتيك المندوب؟',
      child: Builder(
        builder: (sheet) => Column(
          spacing: 8,
          children: [
            for (final one in times)
              ChoiceRow(one.label, isChosen: false, onTap: () => Navigator.pop(sheet, one)),
          ],
        ),
      ),
    );
    if (time == null || !mounted) return;
    await _change(
      (api) =>
          api.put('/merchant-app/pickups/${pickup.id}', {'day': time.day, 'part': time.part.code}),
      'صار ${time.label}',
    );
  }

  Future<void> _print(OwnPickupPlace place) async {
    List<String> numbers = const [];
    final isRead = await submit(() async => numbers = await unprintedAt(ref, place));
    if (!isRead || !mounted) return;
    if (numbers.isEmpty) return refreshReadyShipments(ref);
    await openPrint(context, numbers);
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(workplaceProvider, (_, _) {
      _requests.clear();
      setState(_reset);
    });
    ref.listen(handoverWorkProvider, (_, next) {
      if (next.isLoading || next.hasError || _time == null) return;
      final selected = next.value?.places.where((p) => p.storeId == _storeId).firstOrNull;
      if (selected == null || _timeAt(selected) == null) setState(() => _time = null);
    });
    final now = ref.watch(nowProvider);
    final work = ref.watch(handoverWorkProvider);
    final data = work.value;
    final places = data?.places ?? const <OwnPickupPlace>[];
    final place = data == null ? null : _placeIn(data);
    final going = places.fold(0, (sum, one) => sum + one.ready);
    final isAsked = places.any((one) => one.pickup != null);
    return AppScreen(
      title: Section.hand.tab.label,
      subtitle: switch (going) {
        _ when data != null && places.any((one) => countsAt(data, one).isNotEmpty) =>
          'المندوب عندك الآن',
        0 => 'ما تسلّمه للمندوب وما تستلمه منه',
        _ when isAsked => '${countOrders(going)} عندك، والمندوب مطلوب',
        _ => '${countOrders(going)} عندك، لم تُرسل بعد',
      },
      onRefresh: () async {
        refreshHandovers(ref);
        await ref.read(handoverWorkProvider.future);
      },
      below: places.length < 2
          ? null
          : IgnorePointer(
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
            ),
      children: [
        if (work.hasError && work.hasValue)
          Notice(
            'تعذّر التحديث. ما تراه قد يكون قديماً.',
            tone: Tone.bad,
            action: AppButton(
              'حاول مرة ثانية',
              kind: ButtonKind.plain,
              isSmall: true,
              onPressed: () => ref.invalidate(handoverWorkProvider),
            ),
          ),
        Loaded(
          work,
          onRetry: () => ref.invalidate(handoverWorkProvider),
          builder: (work) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              // المندوب واقف عنده ويسأل عن تغليف طلب
              for (final one in work.packing) PackingCard(one, key: ValueKey(one.id)),
              if (place == null)
                _Nothing(mayAdd: Section.add.isFor(now))
              else
                ..._at(place, work, now),
              ReturnsToTake(work),
              const HandedBefore(),
              _Helpers(storeId: place?.storeId, ready: place?.ready ?? 0),
            ],
          ),
        ),
      ],
    );
  }

  /// ما اختاره. وإلا فالذي يقف المندوب عنده، ثم ما فيه طلبات
  OwnPickupPlace? _placeIn(OwnHandoverWork work) {
    final places = work.places;
    if (_chosen) {
      final chosen = places.where((one) => one.storeId == _storeId).firstOrNull;
      if (chosen != null) return chosen;
    }
    return places.where((one) => countsAt(work, one).isNotEmpty).firstOrNull ??
        places.where((one) => one.ready > 0 && one.pickup == null).firstOrNull ??
        places.where((one) => one.ready > 0).firstOrNull ??
        places.firstOrNull;
  }

  List<Widget> _at(OwnPickupPlace place, OwnHandoverWork work, MemberNow now) {
    final counts = countsAt(work, place);
    final mixed = work.places.length > 1;
    return [
      if (place.ready == 0 && counts.isEmpty && place.pickup == null)
        _Nothing(mayAdd: Section.add.isFor(now))
      else ...[
        AppCard(
          children: [
            NumberedSteps([
              _printStep(place, isHere: counts.isNotEmpty),
              _courierStep(place, counts, now),
              _countStep(counts),
            ]),
          ],
        ),
        ?failureNotice,
      ],
      HandOrders(
        place,
        filtersStore: mixed,
        key: ValueKey(('going', place.storeId)),
        slice: OrderSlice.going,
        count: place.ready,
      ),
      HandOrders(
        place,
        filtersStore: mixed,
        key: ValueKey(('held', place.storeId)),
        slice: OrderSlice.heldBack,
        count: place.heldBack,
      ),
    ];
  }

  NumberedStep _printStep(OwnPickupPlace place, {required bool isHere}) => place.unprinted == 0
      ? const NumberedStep('كل الملصقات مطبوعة', state: StepMark.done)
      : NumberedStep(
          'اطبع الملصقات والصقها',
          state: isHere ? StepMark.later : StepMark.now,
          note: place.unprinted == 1
              ? 'طلب واحد بلا ملصق'
              : '${formatNumber(place.unprinted)} منها بلا ملصق',
          children: [
            AppButton(
              'اطبع الناقص (${formatNumber(place.unprinted)})',
              icon: LucideIcons.printer,
              // المندوب الواقف قبل الطباعة، فالذهبي لتأكيد العدد
              kind: isHere ? ButtonKind.plain : ButtonKind.gold,
              isBusy: isBusy,
              onPressed: () => _print(place),
            ),
          ],
        );

  NumberedStep _courierStep(OwnPickupPlace place, List<OwnHandoverRow> counts, MemberNow now) {
    if (counts.isNotEmpty) return const NumberedStep('المندوب عندك الآن', state: StepMark.done);
    if (place.pickup case final pickup?) {
      return NumberedStep(
        pickupText(pickup),
        state: pickup.isLate || pickup.missed != null ? StepMark.now : StepMark.done,
        note: switch (pickup) {
          OwnPickup(:final missed?) => 'زارك مندوب ولم يستلم: $missed. نرسله من جديد.',
          OwnPickup(isLate: true) => 'الفرع يتابعه. وتستطيع أن تختار موعداً آخر.',
          _ => 'يأخذ كل الطلبات التي تحت',
        },
        children: [
          if (pickup.mayChange)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                AppButton(
                  'غيّر الموعد',
                  kind: ButtonKind.plain,
                  isSmall: true,
                  isBusy: isBusy,
                  onPressed: () => _move(pickup, place.times),
                ),
                AppButton(
                  'ألغِ الموعد',
                  kind: ButtonKind.danger,
                  isSmall: true,
                  isBusy: isBusy,
                  onPressed: () => _change(
                    (api) => api.post('/merchant-app/pickups/${pickup.id}/cancel'),
                    'أُلغي الموعد. اطلبه متى أردت',
                  ),
                ),
              ],
            ),
        ],
      );
    }
    final time = _timeAt(place);
    final isNext = place.unprinted == 0;
    return NumberedStep(
      'اطلب المندوب',
      state: isNext ? StepMark.now : StepMark.later,
      note: !now.isMerchantActive
          ? 'حسابك متوقف الآن، فلا يُطلب مندوب جديد.'
          : place.times.isEmpty
          ? 'لا مواعيد الآن. اسحب للتحديث بعد قليل.'
          : 'متى يأتيك؟',
      children: [
        if (now.isMerchantActive && place.times.isNotEmpty) ...[
          ChoiceChips<OwnPickupTime>(
            wraps: true,
            options: [for (final one in place.times) (one, one.label)],
            chosen: time,
            onChoose: (one) {
              if (isBusy) return;
              setState(() {
                _chosen = true;
                _storeId = place.storeId;
                _time = one;
                failure = null;
              });
            },
          ),
          AppButton(
            'اطلب المندوب',
            icon: LucideIcons.bike,
            kind: isNext ? ButtonKind.gold : ButtonKind.plain,
            isBusy: isBusy,
            onPressed: time == null ? null : () => _ask(place, time),
          ),
        ],
      ],
    );
  }

  NumberedStep _countStep(List<OwnHandoverRow> counts) => NumberedStep(
    'سلّمه الطلبات وأكّد العدد',
    state: counts.isEmpty ? StepMark.later : StepMark.now,
    note: counts.isEmpty ? 'يعدّها معك، ثم تؤكد من هنا' : null,
    children: [
      for (final row in counts) ...[
        Text(
          '${row.courierName == null ? 'عدّ المندوب' : 'عدّ ${row.courierName}'} ${countOrders(row.count)}. تأكد من العدد وسلّمه.',
          style: Texts.body,
        ),
        AppButton(
          'أكّد العدد وسلّم',
          icon: LucideIcons.check,
          kind: ButtonKind.gold,
          onPressed: () => context.push('/handovers/${row.id}'),
        ),
      ],
    ],
  );
}

class _Nothing extends StatelessWidget {
  const _Nothing({required this.mayAdd});
  final bool mayAdd;

  @override
  Widget build(BuildContext context) => AppCard(
    children: [
      const Text('لا طلبات جاهزة للمندوب', style: Texts.title),
      Text(
        'كل طلب جديد يُحفظ يظهر هنا وحده.',
        style: Texts.body.copyWith(color: context.palette.muted),
      ),
      if (mayAdd)
        AppButton(
          'أضف طلباً',
          icon: LucideIcons.plus,
          kind: ButtonKind.gold,
          onPressed: () => context.go(Section.add.path),
        ),
    ],
  );
}

/// أعمال تجهيز لا يحتاجها كل تاجر كل يوم، فهي آخر القسم لا بين خطواته
class _Helpers extends ConsumerWidget {
  const _Helpers({required this.storeId, required this.ready});
  final int? storeId;
  final int ready;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final rows = [
      if (ready > 1)
        LineRow(
          title: 'عدّ طلباتك بالكاميرا',
          note: 'تتأكد قبل أن يصل المندوب أن كلها أمامك',
          mark: const DiamondIcon(LucideIcons.scanBarcode),
          onTap: () => context.push(storeId == null ? '/hand/count' : '/hand/count?store=$storeId'),
        ),
      if (mayIssueLabels(now))
        LineRow(
          title: 'ملصقات فارغة',
          note: 'تطبعها قبل الطلب، وتربط رقمها به عند حفظه',
          mark: const DiamondIcon(LucideIcons.qrCode),
          onTap: () => openBlankLabels(context, ref, storeId ?? now.stores.firstOrNull?.id),
        ),
      if (mayCheckPapers(now))
        LineRow(
          title: 'طابق أوراق الوصولات',
          note: 'تمسحها، ونقول لك أين كل طلب منها',
          mark: const DiamondIcon(LucideIcons.clipboardCheck),
          onTap: () => context.push(papersPath),
        ),
    ];
    return rows.isEmpty
        ? const SizedBox.shrink()
        : Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: [const SectionTitle('يساعدك في التجهيز'), AppCard.rows(rows)],
          );
  }
}
