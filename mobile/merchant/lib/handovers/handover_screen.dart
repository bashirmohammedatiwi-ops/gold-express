import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'batch_screen.dart';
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

  Future<void> _mark(HandoverItem item) async {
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
        _ when !isWaiting => handover.kind.title,
        _ => isPickup ? 'المندوب عندك' : 'استلام الرواجع',
      },
      subtitle: handover == null
          ? null
          : [
              handover.courierName ?? 'من الفرع',
              formatMoment(handover.at),
              ?handover.storeName,
            ].join('، '),
      onBack: () => backFromHandovers(context),
      actions: [
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-handover', filters: {'id': widget.id}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      footer: isWaiting ? _footer(handover!, isPickup: isPickup) : const [],
      children: [
        ?failureNotice,
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (handover) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: switch ((handover.status, handover.kind)) {
              (HandoverStatus.counting, _) => const [_CountsAgain()],
              (HandoverStatus.confirming, HandoverKind.pickup) => _pickup(handover),
              (HandoverStatus.confirming, _) => _returns(handover),
              _ => [_Done(handover), _Items(handover.items)],
            },
          ),
        ),
      ],
    );
  }

  List<Widget> _pickup(OwnHandover handover) => [
    BigCount(handover.count, 'مسحها المندوب'),
    if (handover.left.isNotEmpty) _Left(handover.left),
    const Text('عدّها معه قبل أن تؤكد. بعد التأكيد تصير الشحنات بعهدتنا.'),
    Disclosure('أسماء ما مسحه', children: [_Items(handover.items)]),
  ];

  List<Widget> _returns(OwnHandover handover) => [
    AppCard.rows([
      for (final item in handover.items)
        LineRow(
          title: item.recipientName ?? item.number,
          note: [?item.areaName, formatNumber(item.codAmount)].join('، '),
          mark: Dot(_flaws.containsKey(item.number) ? Tone.bad : Tone.good),
          aside: Text(
            _flaws[item.number]?.kind.label ?? 'سليمة',
            style: _flaws.containsKey(item.number)
                ? Texts.strong.copyWith(color: context.palette.bad)
                : Texts.body.copyWith(color: context.palette.muted),
          ),
          onTap: () => _mark(item),
        ),
    ]),
    Text(
      handover.courierName == null
          ? 'عدّها وافتحها في الفرع. اضغط على التي فيها مشكلة.'
          : 'عدّها وافتحها أمام المندوب. اضغط على التي فيها مشكلة.',
    ),
  ];

  List<Widget> _footer(OwnHandover handover, {required bool isPickup}) {
    final good = formatNumber(handover.count - _flaws.length);
    return [
      AppButton(
        isPickup
            ? 'نعم، أخذ ${formatNumber(handover.count)}'
            : _flaws.isEmpty
            ? 'استلمت $good سليمة'
            : 'استلمت $good سليمة، و${_flaws.length} فيها مشكلة',
        icon: LucideIcons.check,
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: () => _answer(handover, agrees: true),
      ),
      if (isPickup)
        AppButton(
          'العدد مختلف',
          kind: ButtonKind.plain,
          onPressed: isBusy ? null : () => _answer(handover, agrees: false),
        ),
    ];
  }
}

class _CountsAgain extends StatelessWidget {
  const _CountsAgain();

  @override
  Widget build(BuildContext context) => const AppCard(
    tone: CardTone.waiting,
    children: [
      Text('المندوب يعدّها من جديد', style: Texts.strong),
      Text('عدّوها معاً. يظهر العدد هنا عندما يرسله.'),
    ],
  );
}

/// جاهزة عنده ولم يمسحها المندوب
class _Left extends StatelessWidget {
  const _Left(this.items);
  final List<HandoverItem> items;

  static const _named = 3;

  @override
  Widget build(BuildContext context) => AppCard(
    tone: CardTone.waiting,
    spacing: 4,
    children: [
      Text('بقيت عندك: ${formatNumber(items.length)}', style: Texts.strong),
      Text(
        [
          for (final item in items.take(_named)) item.recipientName ?? item.number,
          if (items.length > _named) 'وغيرها',
        ].join('، '),
      ),
      const Text('لم يأخذها، وتبقى جاهزة للاستلام القادم.', style: Texts.small),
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
    return AppCard(
      tone: CardTone.good,
      spacing: 4,
      children: [
        Text(
          handover.kind == HandoverKind.pickup ? 'صارت $count بعهدتنا' : 'استلمت $count سليمة',
          style: Texts.strong,
        ),
        if (flawed > 0) Text('فتحنا قضية لكل واحدة فيها مشكلة: ${formatNumber(flawed)}.'),
        Text(
          handover.byApp ?? true
              ? 'أكدها ${handover.confirmedByName}'
              : 'عدّها معنا ${handover.confirmedByName}، بلا تطبيق',
        ),
      ],
    );
  }
}

class _Items extends StatelessWidget {
  const _Items(this.items);
  final List<HandoverItem> items;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final item in items)
      LineRow(
        title: item.recipientName ?? item.number,
        detail: item.flaw == null ? null : [item.flaw!.label, ?item.note].join('، '),
        note: [item.number, ?item.areaName].join('، '),
        mark: Dot(item.flaw == null ? Tone.good : Tone.bad),
        aside: Text(
          item.codAmount == 0 ? 'مدفوعة' : formatNumber(item.codAmount),
          style: Texts.strong,
        ),
      ),
  ]);
}
