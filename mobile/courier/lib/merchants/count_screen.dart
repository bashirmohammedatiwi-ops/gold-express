import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/while_shown.dart';
import '../day/work_day.dart';
import '../scan/label_reader.dart';
import 'aside_cards.dart';
import 'count.dart';
import 'count_parts.dart';
import 'errands.dart';

/// كشف واحد من أوله إلى آخره: يعدّ عند التاجر، ثم ينتظر تأكيده. والراجع ينتظر تأكيده وحده
class CountScreen extends ConsumerStatefulWidget {
  const CountScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<CountScreen> createState() => _CountScreenState();
}

class _CountScreenState extends ConsumerState<CountScreen> with Submitting, WhileShown {
  /// يؤكد التاجر وهو واقف أمامه
  @override
  Duration get every => const Duration(seconds: 5);

  CountOf get _count => ref.read(countProvider(widget.id).notifier);
  Handover? get _now => ref.read(countProvider(widget.id)).value;

  @override
  void onEach() {
    final isWaiting = switch (_now) {
      Handover(endedAt: null, :final kind, :final status, :final aside) =>
        kind == HandoverKind.returnValue ||
            status == HandoverStatus.confirming ||
            aside.any((one) => one.isAsked),
      _ => false,
    };
    // انقطع الإنترنت: يُسأل في الدورة القادمة
    if (isWaiting) _count.refresh().onError<ApiFailure>((_, _) {});
  }

  Future<void> _withoutApp() async {
    final name = await showSheet<String>(
      context,
      title: 'من عدّ معك؟',
      child: const ReceiverName(label: 'اسم من عدّ معك', agreed: 'عدّ معي ووافق'),
    );
    if (name != null) await submit(() => _count.confirmedBy(name));
  }

  Future<void> _askPacking(HandoverItem item) async {
    final photo = await ref.read(takePhotoProvider)(PhotoSource.camera);
    if (photo != null) await submit(() => _count.askPacking(item.number, photo));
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
    if (isSure ?? false) await submit(_count.callOff);
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(countProvider(widget.id));
    final count = value.value;
    return AppScreen(
      title: count == null ? 'كشف العد' : placeName(count.merchantName, count.storeName),
      subtitle: switch (count?.kind) {
        HandoverKind.pickup => 'استلام',
        HandoverKind.returnValue => 'تسليم راجع',
        _ => null,
      },
      onBack: () => context.go('/merchants'),
      footer: count == null ? const [] : [?failureNotice, ..._footer(count)],
      children: [
        Loaded(
          value,
          onRetry: () => ref.invalidate(countProvider(widget.id)),
          builder: (count) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: _content(count),
          ),
        ),
      ],
    );
  }

  List<Widget> _footer(Handover count) {
    if (count.endedAt != null) {
      return [AppButton('تم', kind: ButtonKind.gold, onPressed: () => context.go('/merchants'))];
    }
    if (count.kind == HandoverKind.returnValue) return const [];
    if (count.status == HandoverStatus.confirming) {
      return [
        AppButton(
          'التاجر لا يستعمل التطبيق',
          kind: ButtonKind.plain,
          isBusy: isBusy,
          onPressed: _withoutApp,
        ),
        AppButton('ألغِ العد', kind: ButtonKind.quiet, onPressed: isBusy ? null : _callOff),
      ];
    }
    final isAll = count.left.isEmpty && !count.aside.any((one) => one.isOpen);
    return [
      if (count.count > 0)
        AppButton(
          isAll
              ? 'استلمت ${count.count}، ويؤكدها التاجر'
              : 'اكتفِ بـ${count.count}، ويؤكدها التاجر',
          kind: isAll ? ButtonKind.gold : ButtonKind.plain,
          isBusy: isBusy,
          onPressed: () => submit(_count.send),
        ),
      AppButton('ألغِ العد', kind: ButtonKind.quiet, onPressed: isBusy ? null : _callOff),
    ];
  }

  static int _shown(Handover count) =>
      count.count + count.left.length + count.aside.where((one) => one.isOpen).length;

  List<Widget> _content(Handover count) => switch (count) {
    Handover(status: HandoverStatus.cancelled) => [
      AppCard(
        children: [
          const Text('أُلغي هذا العد', style: Texts.strong),
          Text(count.note ?? ''),
        ],
      ),
    ],
    Handover(endedAt: final _?) => [ConfirmedCount(count)],
    Handover(kind: HandoverKind.returnValue) => _returning(count),
    Handover(status: HandoverStatus.confirming) => [
      AppCard(
        tone: CardTone.waiting,
        children: [
          Text(
            formatNumber(count.count),
            textAlign: TextAlign.center,
            style: Texts.figure.copyWith(fontSize: 58),
          ),
          const Text('ننتظر تأكيد التاجر', textAlign: TextAlign.center, style: Texts.strong),
          const Text(
            'وصل العدد إلى هاتفه. تصير بعهدتك بعد أن يؤكده.',
            textAlign: TextAlign.center,
            style: Texts.small,
          ),
        ],
      ),
      ScannedItems(count.items),
    ],
    _ => [
      if (count.note case final note?)
        Notice('عدّ التاجر غير عددك: $note. عدّاها معاً.', tone: Tone.warn),
      CountedCard(count.count, 'من ${_shown(count)} مسحتها'),
      for (final one in count.aside)
        AsideCard(one, count: _count, key: ValueKey((one.kind, one.number))),
      LabelReader(
        // تبقى الكاميرا نفسها عندما تظهر فوقها بطاقة أو تختفي
        key: const ValueKey('reader'),
        mayWrite: true,
        hint: 'امسح ما تأخذه. ما لم تمسحه يبقى عند التاجر.',
        onRead: _count.scan,
      ),
      if (_lastIn(count) case final last?)
        AppButton(
          'تغليف شحنة ${last.recipientName ?? last.number} ضعيف؟ صوّره',
          kind: ButtonKind.quiet,
          icon: LucideIcons.camera,
          isBusy: isBusy,
          onPressed: () => _askPacking(last),
        ),
      if (count.items.isNotEmpty)
        ScannedItems(count.items, onTakeOut: (number) => submit(() => _count.takeOut(number))),
      if (count.left.isNotEmpty)
        Disclosure('لم تُمسح (${count.left.length})', children: [ItemRows(count.left)]),
    ],
  };

  HandoverItem? _lastIn(Handover count) =>
      count.items.where((one) => one.number == _count.lastScanned).firstOrNull;

  List<Widget> _returning(Handover count) {
    final day = ref.watch(workDayProvider)?.server;
    final place = day?.errands.counts.where((one) => one.id == count.id).firstOrNull;
    return [
      CountedCard(count.count, 'راجعة تسلّمها له'),
      if (place != null) PlaceCard(address: place.address, phone: place.phone),
      AppCard(
        children: [
          const Text('يؤكدها التاجر من تطبيقه', style: Texts.strong),
          const Text(
            'اعددها أمامه، ثم يفتح تطبيقه ويؤكد. إذا كان بلا تطبيق فاتصل بالفرع وهو عندك، '
            'ويكتب المشرف اسم من استلمها.',
          ),
          if (day?.branchPhone case final phone?)
            AppButton(
              'اتصل بالفرع',
              kind: ButtonKind.plain,
              icon: LucideIcons.phone,
              onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
            ),
          const Text('لم يستلمها؟ أعدها إلى موظف المخزن.', style: Texts.small),
        ],
      ),
      Disclosure('ما فيها (${count.count})', children: [ItemRows(count.items)]),
    ];
  }
}
