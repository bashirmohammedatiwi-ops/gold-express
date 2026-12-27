import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/while_shown.dart';
import 'aside_rows.dart';
import 'count.dart';
import 'count_parts.dart';
import 'errands.dart';
import 'follows_count.dart';
import 'returned_to_him.dart';

/// كشف واحد من أوله إلى آخره: يعدّ عند التاجر، ثم ينتظر تأكيده. والراجع ينتظر تأكيده وحده
class CountScreen extends ConsumerStatefulWidget {
  const CountScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<CountScreen> createState() => _CountScreenState();
}

class _CountScreenState extends ConsumerState<CountScreen>
    with Submitting, WhileShown, FollowsCount {
  @override
  int get countId => widget.id;

  Handover? get _now => ref.read(countProvider(widget.id)).value;

  Future<void> _withoutApp() async {
    final name = await showSheet<String>(
      context,
      title: 'من عدّ معك؟',
      child: const ReceiverName(label: 'اسم من عدّ معك', agreed: 'عدّ معي ووافق'),
    );
    if (name != null) await submit(() => count.confirmedBy(name));
  }

  void _openAside(String number) => context.go('/merchants/counts/${widget.id}/$number');

  Future<void> _askPacking(HandoverItem item) async {
    final photo = await ref.read(takePhotoProvider)(PhotoSource.camera);
    if (photo == null) return;
    await submit(() async {
      await count.askPacking(item.number, photo);
      if (mounted) _openAside(item.number);
    });
  }

  /// الغالية تفتح شاشتها وهي في يده
  Future<String> _scan(String code) async {
    final item = await count.scan(code);
    if (item == null) {
      final toSeal = _now?.aside.where((one) => one.needsPhoto).lastOrNull;
      if (toSeal != null && mounted) _openAside(toSeal.number);
      return 'قيمتها عالية، فلا تدخل العدد قبل موافقة المدير';
    }
    return [
      item.recipientName ?? item.number,
      ?item.areaName,
      if (item.codAmount case final amount?) formatNumber(amount),
    ].join('، ');
  }

  Future<void> _callOff() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'تلغي هذا العد؟',
      child: Builder(
        builder: (context) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 14,
          children: [
            const Text('تبقى الشحنات عند التاجر، ولا تأخذ منها شيئاً.'),
            AppButton('ألغِ العد', onPressed: () => Navigator.pop(context, true)),
          ],
        ),
      ),
    );
    if (isSure ?? false) await submit(count.callOff);
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(countProvider(widget.id));
    final now = value.value;
    return AppScreen(
      title: now == null ? 'كشف العد' : placeName(now.merchantName, now.storeName),
      subtitle: switch (now?.kind) {
        HandoverKind.pickup => 'استلام',
        HandoverKind.returnValue => 'رواجع تسلّمها له',
        _ => null,
      },
      isBlue: true,
      onBack: () => context.go('/merchants'),
      footer: now == null ? const [] : [?failureNotice, ..._footer(now)],
      children: [
        Loaded(
          value,
          onRetry: () => ref.invalidate(countProvider(widget.id)),
          builder: (now) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: _content(now),
          ),
        ),
      ],
    );
  }

  List<Widget> _footer(Handover now) => switch (now) {
    Handover(endedAt: final _?) => [
      AppButton('رجوع إلى دربي', kind: ButtonKind.gold, onPressed: () => context.go('/day')),
    ],
    Handover(kind: HandoverKind.returnValue) => const [],
    Handover(status: HandoverStatus.confirming) => [
      AppButton(
        'التاجر لا يستعمل التطبيق',
        kind: ButtonKind.plain,
        isBusy: isBusy,
        onPressed: _withoutApp,
      ),
      _callOffButton,
    ],
    _ => [
      if (now.count > 0)
        AppButton(
          _isAll(now)
              ? 'استلمت ${now.count}، ويؤكدها التاجر'
              : 'اكتفِ بـ${now.count}، ويؤكدها التاجر',
          kind: _isAll(now) ? ButtonKind.gold : ButtonKind.plain,
          isBusy: isBusy,
          onPressed: () => submit(count.send),
        ),
      _callOffButton,
    ],
  };

  Widget get _callOffButton =>
      AppButton('ألغِ العد', kind: ButtonKind.quiet, onPressed: isBusy ? null : _callOff);

  static bool _isAll(Handover now) => now.left.isEmpty && !now.aside.any((one) => one.isOpen);
  static int _shown(Handover now) =>
      now.count + now.left.length + now.aside.where((one) => one.isOpen).length;

  List<Widget> _content(Handover now) => switch (now) {
    Handover(status: HandoverStatus.cancelled) => [
      AppCard(
        children: [
          const Text('أُلغي هذا العد', style: Texts.strong),
          Text(now.note ?? ''),
        ],
      ),
    ],
    Handover(endedAt: final _?) => [ConfirmedCount(now), ItemRows(now.items)],
    Handover(kind: HandoverKind.returnValue) => [ReturnedToHim(now)],
    Handover(status: HandoverStatus.confirming) => [
      const Milestone(
        'ننتظر تأكيد التاجر',
        stamp: Stamp.waiting(),
        text: 'وصل العدد إلى هاتفه. تصير الشحنات بعهدتك بعد أن يؤكده.',
      ),
      Text(
        formatNumber(now.count),
        textAlign: TextAlign.center,
        style: Texts.figure.copyWith(fontSize: 80, height: 1.1, color: Palette.onHero),
      ),
      ScannedItems(now.items),
    ],
    _ => _counting(now),
  };

  List<Widget> _counting(Handover now) => [
    if (now.note case final note?) Notice('$note. راجعا العدد معاً.', tone: Tone.warn),
    BigCount(now.count, 'من ${_shown(now)} مسحتها'),
    LabelReader(
      // تبقى الكاميرا نفسها عندما يظهر فوقها تنبيه أو يختفي
      key: const ValueKey('reader'),
      mayWrite: true,
      hint: 'امسح ما تأخذه. ما لم تمسحه يبقى عند التاجر.',
      onRead: _scan,
    ),
    if (_lastIn(now) case final last?)
      AppCard.rows([
        LineRow(
          title: last.recipientName ?? last.number,
          note: 'آخر ما مسحته',
          aside: AppButton(
            'تغليف ضعيف؟',
            kind: ButtonKind.quiet,
            icon: LucideIcons.camera,
            isSmall: true,
            isBusy: isBusy,
            onPressed: () => _askPacking(last),
          ),
        ),
      ]),
    if (now.aside.isNotEmpty) AsideRows(now.aside, onOpen: (check) => _openAside(check.number)),
    if (now.items.isNotEmpty)
      ScannedItems(now.items, onTakeOut: (number) => submit(() => count.takeOut(number))),
    if (now.left.isNotEmpty)
      Disclosure('لم تُمسح (${now.left.length})', children: [ItemRows(now.left)]),
  ];

  HandoverItem? _lastIn(Handover now) =>
      now.items.where((one) => one.number == count.lastScanned).firstOrNull;
}
