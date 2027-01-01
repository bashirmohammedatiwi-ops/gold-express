import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../home/where_now.dart';
import '../session/me.dart';
import '../shipments/shipment_data.dart';
import '../tabs.dart';
import 'hand_screen.dart';
import 'flaw_sheet.dart';
import 'handover_data.dart';
import 'tasks.dart';

/// كشف واحد: يؤكد ما أخذه المندوب، أو يستلم رواجعه. وبعد التأكيد يبقى سنداً يُقرأ
class HandoverScreen extends ConsumerStatefulWidget {
  const HandoverScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<HandoverScreen> createState() => _HandoverScreenState();
}

class _HandoverScreenState extends ConsumerState<HandoverScreen> with Submitting {
  /// ما وجد فيه مشكلة. غيره سليم بلا ضغطة
  final Map<String, Flaw> _flaws = {};

  /// ما رآه من الرواجع بالكاميرا. وما لم يره لا نقول عنه شيئاً حتى يؤكد هو
  final Set<String> _seen = {};

  /// عدّها المندوب، ولم تجدها كاميرا التاجر أمامهما
  List<OwnHandoverItem> _notFound = const [];

  Future<void> _answer(OwnHandover handover, {required bool agrees}) async {
    await submit(
      () => ref.read(apiProvider).post('/merchant-app/handovers/${widget.id}/answer', {
        'agrees': agrees,
        'count': handover.count,
        'flaws': [
          for (final MapEntry(key: number, value: flaw) in _flaws.entries)
            {'number': number, 'flaw': flaw.kind.code, 'note': flaw.note},
        ],
      }),
    );
    if (mounted) refreshHandovers(ref);
  }

  /// عدّها بالكاميرا مع المندوب. ما لم يجده من الرواجع لم يصله، إلا ما كتب بيده
  /// أن فيه مشكلة: التالفة هي التي لا يُقرأ ملصقها. وما أخذه المندوب يراجعه معه
  Future<void> _count(OwnHandover handover) async {
    final missing = await context.push<Set<String>>('/handovers/${widget.id}/count');
    if (missing == null || !mounted) return;
    setState(() {
      if (handover.kind == HandoverKind.pickup) {
        _notFound = [
          for (final item in handover.items)
            if (missing.contains(item.number)) item,
        ];
        return;
      }
      _seen.addAll(
        handover.items.map((item) => item.number).where((number) => !missing.contains(number)),
      );
      _flaws
        ..removeWhere((_, flaw) => flaw.kind == ReturnFlaw.notReceived)
        ..addAll({
          for (final number in missing)
            if (!_flaws.containsKey(number)) number: (kind: ReturnFlaw.notReceived, note: null),
        });
    });
  }

  Future<void> _mark(OwnHandoverItem item) async {
    final marked = await askFlaw(context, item, _flaws[item.number]);
    if (marked == null) return;
    setState(() {
      switch (marked.flaw) {
        case final flaw?:
          _flaws[item.number] = flaw;
        case null:
          _flaws.remove(item.number);
      }
    });
  }

  /// أُكد بلا تطبيق، وصاحبه يقول غير ذلك
  Future<void> _object(OwnHandoverItem item) async {
    final flaw = (await askFlaw(context, item, null))?.flaw;
    if (flaw == null) return;
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/handovers/${widget.id}/objections', {
        'number': item.number,
        'flaw': flaw.kind.code,
        'note': flaw.note,
      }),
    );
    if (!mounted) return;
    refreshHandovers(ref);
    if (isDone) showToast(context, 'فتحنا قضية، والفرع يتابعها');
  }

  @override
  Widget build(BuildContext context) {
    final provider = handoverProvider(widget.id);
    final found = ref.watch(provider);
    final handover = found.value;
    final isPickup = handover?.kind == HandoverKind.pickup;
    final isWaiting = handover?.status == HandoverStatus.confirming;
    return AppScreen(
      title: switch (handover) {
        null => 'كشف العد',
        // يعدّها من جديد وهي ما زالت عنده، فلا نقول «سلّمت»
        OwnHandover(status: HandoverStatus.confirming || HandoverStatus.counting) =>
          isPickup ? 'المندوب عندك' : 'استلام الرواجع',
        _ => handover.kind.title,
      },
      subtitle: handover == null
          ? null
          : [
              handover.courierName ?? 'من الفرع',
              formatMoment(handover.at),
              ?handover.storeName,
            ].join('، '),
      // الرواجع تُفتح واحدة واحدة على الأبيض. وما عداها رقم واحد يُقرأ من بعيد
      isBlue: handover != null && (isPickup || !isWaiting),
      onBack: () => backFromHandovers(context),
      actions: [
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-handover', filters: {'id': widget.id}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      footer: switch (handover) {
        final handover? when isWaiting => _footer(handover, isPickup: isPickup),
        // سلّمها، فأول سؤاله: أين أراها الآن؟
        OwnHandover(kind: HandoverKind.pickup, status: HandoverStatus.done)
            when Section.orders.isFor(ref.watch(nowProvider)) =>
          [
            AppButton(
              'افتح ما عند الشركة',
              icon: LucideIcons.warehouse,
              kind: ButtonKind.gold,
              onPressed: () => openOrders(context, ref, OwnView.running, slice: OrderSlice.company),
            ),
          ],
        _ => const [],
      },
      children: [
        ?failureNotice,
        ?staleNotice(found, onRetry: () => ref.invalidate(provider)),
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (handover) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: switch ((handover.status, handover.kind)) {
              (HandoverStatus.counting, _) => const [
                Milestone(
                  'المندوب يعدّها من جديد',
                  stamp: Stamp.waiting(),
                  text: 'عدّوها معاً. يظهر العدد هنا عندما يرسله.',
                ),
              ],
              (HandoverStatus.confirming, HandoverKind.pickup) => _pickup(handover),
              (HandoverStatus.confirming, _) => _returns(handover),
              _ => [
                _Done(handover),
                _Items(handover.items, onObject: handover.objectBy == null ? null : _object),
              ],
            },
          ),
        ),
      ],
    );
  }

  List<Widget> _pickup(OwnHandover handover) => [
    Ticket(
      stub: handover.left.isEmpty
          ? const Text('عدّها معه قبل أن تؤكد. بعد التأكيد تصير عند الشركة.')
          : _Named(
              'بقيت عندك: ${formatNumber(handover.left.length)}',
              handover.left,
              'لم يأخذها، وتبقى جاهزة للاستلام القادم.',
            ),
      children: [
        MergeSemantics(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'الطلبات التي عدّها المندوب',
                style: Texts.body.copyWith(color: context.palette.muted),
              ),
              Text(
                formatNumber(handover.count),
                style: Texts.figure.copyWith(fontSize: 80, height: 1.1),
              ),
            ],
          ),
        ),
      ],
    ),
    if (_notFound.isNotEmpty)
      AppCard(
        tone: CardTone.waiting,
        children: [
          _Named(
            'لم تمسح: ${formatNumber(_notFound.length)}',
            _notFound,
            'راجعها مع المندوب قبل أن تؤكد.',
          ),
        ],
      ),
    _Items(handover.items),
  ];

  List<Widget> _returns(OwnHandover handover) => [
    AppCard.rows([
      for (final item in handover.items)
        LineRow(
          title: item.recipientName ?? item.number,
          note: [?item.areaName, formatNumber(item.codAmount)].join('، '),
          mark: Dot(switch (null) {
            _ when _flaws.containsKey(item.number) => Tone.bad,
            _ when _seen.contains(item.number) => Tone.good,
            _ => Tone.neutral,
          }),
          aside: switch (_flaws[item.number]) {
            final flaw? => Text(
              inOrderWords(flaw.kind.label),
              style: Texts.strong.copyWith(color: context.palette.bad),
            ),
            null => null,
          },
          onTap: () => _mark(item),
        ),
    ]),
    Text(
      handover.courierName == null
          ? 'عدّها وافتحها في الفرع. اضغط على التي فيها مشكلة.'
          : 'عدّها وافتحها أمام المندوب. اضغط على التي فيها مشكلة.',
    ),
    _countButton(handover),
  ];

  Widget _countButton(OwnHandover handover) => AppButton(
    'عدّها بالكاميرا',
    icon: LucideIcons.scanBarcode,
    kind: ButtonKind.plain,
    onPressed: isBusy ? null : () => _count(handover),
  );

  List<Widget> _footer(OwnHandover handover, {required bool isPickup}) {
    if (isPickup) {
      return [
        SlideToConfirm(
          'أخذ ${formatNumber(handover.count)}',
          onConfirmed: () => _answer(handover, agrees: true),
        ),
        Row(
          spacing: 10,
          children: [
            Expanded(child: _countButton(handover)),
            Expanded(
              child: AppButton(
                'العدد مختلف',
                kind: ButtonKind.plain,
                onPressed: isBusy ? null : () => _answer(handover, agrees: false),
              ),
            ),
          ],
        ),
      ];
    }
    final good = formatNumber(handover.count - _flaws.length);
    return [
      AppButton(
        _flaws.isEmpty ? 'استلمت $good سليمة' : 'استلمت $good سليمة، و${_flaws.length} فيها مشكلة',
        icon: LucideIcons.check,
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: () => _answer(handover, agrees: true),
      ),
    ];
  }
}

/// شحنات قليلة تحتاج نظرة، بأسمائها
class _Named extends StatelessWidget {
  const _Named(this.title, this.items, this.then);
  final String title;
  final List<OwnHandoverItem> items;
  final String then;

  static const _named = 3;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    spacing: 4,
    children: [
      Text(title, style: Texts.strong.copyWith(color: context.palette.goldText)),
      Text(
        [
          for (final item in items.take(_named)) item.recipientName ?? item.number,
          if (items.length > _named) 'وغيرها',
        ].join('، '),
      ),
      Text(then, style: Texts.small),
    ],
  );
}

class _Done extends StatelessWidget {
  const _Done(this.handover);
  final OwnHandover handover;

  @override
  Widget build(BuildContext context) {
    final flawed = handover.items.where((item) => item.flaw != null).length;
    final count = formatNumber(handover.count - flawed);
    return Milestone(
      switch (handover.kind) {
        HandoverKind.pickup => 'صار عند الشركة ${countOrders(handover.count)}',
        _ when handover.byApp == false => 'سلّمنا $count سليمة',
        _ => 'استلمت $count سليمة',
      },
      stamp: handover.objectBy == null ? const Stamp() : const Stamp.waiting(),
      text: [
        if (flawed > 0) 'فتحنا قضية لكل واحدة فيها مشكلة: ${formatNumber(flawed)}.',
        handover.byApp ?? true
            ? 'أكّد العدد ${handover.confirmedByName}.'
            : 'عدّها معنا ${handover.confirmedByName}، بلا تطبيق.',
        if (handover.objectBy case final end?)
          'إذا لم تصلك واحدة أو فيها مشكلة، فاضغط عليها قبل ${formatMoment(end)}.',
      ].join('\n'),
    );
  }
}

class _Items extends StatelessWidget {
  const _Items(this.items, {this.onObject});
  final List<OwnHandoverItem> items;

  /// ما زال له أن يعترض. ما اعترض عليه مرة له قضيته
  final ValueChanged<OwnHandoverItem>? onObject;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final item in items)
      LineRow(
        title: item.recipientName ?? item.number,
        detail: item.flaw == null ? null : [inOrderWords(item.flaw!.label), ?item.note].join('، '),
        note: [item.number, ?item.areaName].join('، '),
        mark: Dot(item.flaw == null ? Tone.good : Tone.bad),
        aside: Text(
          item.codAmount == 0 ? 'مدفوع' : formatNumber(item.codAmount),
          style: Texts.strong,
        ),
        onTap: onObject == null || item.flaw != null ? null : () => onObject!(item),
      ),
  ]);
}
