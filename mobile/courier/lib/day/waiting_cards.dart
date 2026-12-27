import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../help/my_report.dart';
import '../help/report_status.dart';
import '../location.dart';
import '../store/phone_store.dart';
import 'day_sync.dart';
import 'work_day.dart';

/// ما يحتاجه الآن فوق عمله: رد خطره، ثم ما رُفض، ثم ما تغير، ثم طلبات المبلغ
class WaitingCards extends ConsumerWidget {
  const WaitingCards(this.day, {super.key, this.isFolded = false});
  final WorkDay day;

  /// فوق الزبون يكفي أولها، والباقي في الدرب
  final bool isFolded;

  /// أكثر منها تدفع الزبون عن الشاشة
  static const _most = 2;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isLocationBlocked = ref.watch(locationBlockedProvider).value ?? false;
    final urgent = day.reports.where((one) => one.isUrgent).firstOrNull;
    final cards = [if (isLocationBlocked) const _LocationCard(), ..._cardsOf(day)];
    final isCut = isFolded && cards.length > _most;
    if (urgent == null && cards.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        // رد الفرع على خطر لا يُطوى أبداً
        if (urgent != null) _ReportCard(urgent),
        ...isCut ? cards.take(1) : cards,
        if (isCut)
          AppButton(
            'و${cards.length - 1} غيرها تنتظرك',
            kind: ButtonKind.plain,
            onPressed: () => context.go('/day/road'),
          ),
      ],
    );
  }
}

List<Widget> _cardsOf(WorkDay day) => [
  for (final result in day.results)
    if (result.outcome == ResultOutcome.again || result.outcome == ResultOutcome.supervisor)
      _RefusedCard(result),
  for (final photo in day.refusedPhotos) _RefusedPhoto(photo),
  for (final stop in day.toVisit)
    if (stop.isChanged)
      _StopBar(
        stop,
        icon: LucideIcons.pencil,
        isForHim: true,
        title: 'تغيّر ${stop.stop.changes.map((change) => change.kind.label).join(' و')}',
        note: '${stop.name}، ${stop.area}. افتحها وأجب قبل انتهاء الوقت',
        dueAt: stop.stop.changes.first.dueAt,
      ),
  for (final stop in day.toVisit)
    if (stop.stop.askedAmount case final asked? when !stop.isChanged && stop.heard == null)
      _amountBar(stop, asked),
];

Widget _amountBar(WorkStop stop, CourierStopAskedAmount asked) {
  final shop = stop.stop.merchantName;
  final before = formatNumber(stop.stop.codAmount);
  final (title, icon) = switch (asked.status) {
    AmountStatus.waiting => ('ننتظر رد $shop', LucideIcons.hourglass),
    AmountStatus.approved => ('وافق $shop: استلم $before', LucideIcons.check),
    AmountStatus.expired => ('لم يرد $shop: يبقى $before', LucideIcons.hourglass),
    _ => ('رفض $shop: يبقى $before', LucideIcons.x),
  };
  final isWaiting = asked.status == AmountStatus.waiting;
  final wish = asked.amount == stop.stop.codAmount
      ? asked.kind.label
      : '${formatNumber(asked.amount)} بدل $before';
  return _StopBar(
    stop,
    icon: icon,
    isForHim: asked.status == AmountStatus.approved,
    title: title,
    note: isWaiting
        ? '$wish لـ${stop.name}. أكمل غيرها، والرد يظهر هنا'
        : '${stop.name}، ${stop.area}. اضغط لتكمل الزيارة نفسها',
    dueAt: isWaiting ? asked.dueAt : null,
  );
}

/// آخر خطر أو عطل بلّغ عنه، ورد الفرع عليه
class _ReportCard extends StatelessWidget {
  const _ReportCard(this.report);
  final MyReport report;

  @override
  Widget build(BuildContext context) => AppCard(
    tone: report.answer == null ? CardTone.waiting : CardTone.good,
    children: [
      Text(report.kind.label, style: Texts.small),
      ReportStatus(report),
    ],
  );
}

/// بلا موقع يُسأل عن كل تسليم، ومال بعض التجار ينتظر نقده
class _LocationCard extends ConsumerStatefulWidget {
  const _LocationCard();

  @override
  ConsumerState<_LocationCard> createState() => _LocationCardState();
}

class _LocationCardState extends ConsumerState<_LocationCard> {
  late final AppLifecycleListener _back = AppLifecycleListener(
    onResume: () => ref.invalidate(locationBlockedProvider),
  );

  @override
  void initState() {
    super.initState();
    _back;
  }

  @override
  void dispose() {
    _back.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => const AppCard(
    tone: CardTone.waiting,
    children: [
      Text('الموقع مغلق في هاتفك', style: Texts.strong),
      Text('كل تسليم يُسجل معه مكانه. بلا موقع يسألك المشرف عنه عند الإقفال.'),
      AppButton('افتح الموقع', kind: ButtonKind.plain, onPressed: openLocationSettings),
    ],
  );
}

/// شريط عن شحنة، يفتحها. الذهبي ينتظره هو، والهادئ ينتظر غيره
class _StopBar extends ConsumerWidget {
  const _StopBar(
    this.stop, {
    required this.icon,
    required this.isForHim,
    required this.title,
    required this.note,
    required this.dueAt,
  });
  final WorkStop stop;
  final IconData icon;
  final bool isForHim;
  final String title;
  final String note;
  final String? dueAt;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = context.palette;
    final (fill, color) = switch (Ground.of(context).isBlue) {
      _ when isForHim => (Palette.gold, Palette.onGold),
      true => (Ground.veil, Palette.onHero),
      false => (palette.wash, palette.ink),
    };
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: Material(
          color: fill,
          borderRadius: context.shape.action,
          clipBehavior: Clip.antiAlias,
          textStyle: Texts.body.copyWith(color: color),
          child: InkWell(
            onTap: () => context.go('/day/${stop.number}'),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              child: Row(
                spacing: 12,
                children: [
                  Icon(icon, size: 22, color: color),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: Texts.strong),
                        Text(note, style: Texts.small),
                      ],
                    ),
                  ),
                  if (dueAt case final dueAt?)
                    Countdown(
                      DateTime.parse(dueAt),
                      key: ValueKey(dueAt),
                      onEnd: ref.read(daySyncProvider.notifier).now,
                    )
                  else
                    Icon(LucideIcons.chevronLeft, size: 22, color: color),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// النتيجة وصلت وصورتها لا، فيعرف الآن ولا يُسأل عنها بعد أيام
class _RefusedPhoto extends ConsumerWidget {
  const _RefusedPhoto(this.photo);
  final KeptPhoto photo;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppCard(
    tone: CardTone.waiting,
    children: [
      Row(
        spacing: 14,
        children: [
          PhotoTile(AsyncData(photo.content), label: 'الصورة'),
          Expanded(child: Text('صورة ${photo.number} لم تُقبل', style: Texts.strong)),
        ],
      ),
      Text(photo.refusal!),
      const Text('وصلت نتيجتها. أخبر المشرف قبل نهاية اليوم.'),
      AppButton(
        'عرفت',
        kind: ButtonKind.plain,
        onPressed: () => ref.read(storeProvider).forgetPhoto(photo.id),
      ),
    ],
  );
}

/// نتيجة لم يقبلها السيرفر: يسجلها من جديد، أو هي عند المشرف
class _RefusedCard extends ConsumerWidget {
  const _RefusedCard(this.result);
  final RecordedResult result;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isHis = result.outcome == ResultOutcome.again;
    final name = result.recipientName ?? result.number;
    return AppCard(
      tone: CardTone.waiting,
      children: [
        Text(isHis ? 'سجّل $name من جديد' : 'نتيجة $name عند المشرف', style: Texts.strong),
        Text(result.message ?? 'لم تُقبل نتيجتها'),
        if (!isHis) const Text('حفظنا ما سجلته كما هو. لا تسجلها ثانية، ويسألك المشرف عنها.'),
        if (isHis)
          AppButton('افتحها', onPressed: () => context.go('/day/${result.number}'))
        else
          AppButton(
            'عرفت',
            kind: ButtonKind.plain,
            onPressed: () => ref.read(storeProvider).dismiss(result),
          ),
      ],
    );
  }
}
