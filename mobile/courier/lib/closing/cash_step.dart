import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../account/cash_split.dart';
import '../day/day_figures.dart';
import '../day/day_header.dart';
import '../day/day_sync.dart';
import '../store/kept_lists.dart';
import 'closing_steps.dart';

/// نقده عند المحاسب: إذا طابق انتهى وحده، وإذا بقي فرق أجاب هنا
class CashStep extends ConsumerStatefulWidget {
  const CashStep(this.day, {super.key});
  final CourierDay day;

  @override
  ConsumerState<CashStep> createState() => _CashStepState();
}

class _CashStepState extends ConsumerState<CashStep> with Submitting {
  Future<void> _answer(OwnCashClosing closing, ClosingAnswer answer) async {
    await submit(
      () => ref.read(apiProvider).post('/cash-closings/${closing.id}/answer', {
        'answer': answer.code,
      }),
    );
    if (mounted) await ref.read(daySyncProvider.notifier).now();
  }

  @override
  Widget build(BuildContext context) => switch (widget.day.cashClosing) {
    null when widget.day.cash == 0 => _screen(
      isBlue: true,
      title: 'إنهاء يومك',
      actions: [DayDownload(widget.day.courierId)],
      children: const [
        Milestone(
          'انتهى يومك',
          stamp: Stamp.of(LucideIcons.moon, tone: Tone.warn),
          text: 'لا نقد عليك. نراك غداً.',
        ),
      ],
    ),
    null => _screen(
      isBlue: true,
      title: 'إنهاء يومك',
      actions: [DayDownload(widget.day.courierId)],
      isAtCash: true,
      children: [_ToHandIn(widget.day, ref.watch(teamProvider).value)],
    ),
    OwnCashClosing(closedAt: null) && final closing => _screen(
      title: 'في العدّ فرق',
      subtitle: 'عدّه ${closing.cashierName}',
      actions: [_paperOf(closing)],
      isAtCash: true,
      footer: [if (closing.canAnswer) ..._answers(closing)],
      children: _difference(closing),
    ),
    final closing => _screen(
      isBlue: true,
      title: 'إنهاء يومك',
      actions: [_paperOf(closing)],
      children: [_Closed(closing), _HowItWasCounted(closing)],
    ),
  };

  AppScreen _screen({
    required String title,
    String? subtitle,
    bool isBlue = false,
    bool isAtCash = false,
    required List<Widget> actions,
    List<Widget> footer = const [],
    required List<Widget> children,
  }) => AppScreen(
    title: title,
    subtitle: subtitle,
    isBlue: isBlue,
    below: isAtCash ? const StepsLine(closingSteps, at: 1) : null,
    onBack: () => context.go('/account'),
    actions: actions,
    onRefresh: ref.read(daySyncProvider.notifier).now,
    footer: [?failureNotice, ...footer],
    children: children,
  );

  Widget _paperOf(OwnCashClosing closing) =>
      DownloadAction('cash-closing', filters: {'id': closing.id});

  /// الخطأ في العدّ أكثر من النقص، فيُعاد أولاً. ولا ذهب على قبول الفرق
  List<Widget> _answers(OwnCashClosing closing) => [
    AppButton(
      'عدّوا مرة ثانية',
      icon: LucideIcons.rotateCcw,
      isBusy: isBusy,
      onPressed: () => _answer(closing, ClosingAnswer.recount),
    ),
    AppButton(
      'العدّ صحيح، ${formatNumber(closing.counted)}',
      kind: ButtonKind.plain,
      onPressed: isBusy ? null : () => _answer(closing, ClosingAnswer.agreed),
    ),
  ];

  List<Widget> _difference(OwnCashClosing closing) => [
    AppCard(
      tone: CardTone.bad,
      children: [
        _BigSum(
          _differenceName(closing),
          closing.difference.abs(),
          align: CrossAxisAlignment.center,
        ),
      ],
    ),
    AppCard(
      children: [AmountLine('المطلوب', closing.expected), AmountLine('المعدود', closing.counted)],
    ),
    if (closing.answer == ClosingAnswer.recount)
      const AppCard(
        tone: CardTone.waiting,
        children: [
          Text('طلبت عدّاً ثانياً', style: Texts.strong),
          Text('عدّوها أمامك. إذا بقي الفرق يعدّها المشرف أمامكما، ويُعتمد عدّه.'),
        ],
      )
    else
      Text(
        '«العدّ صحيح» تؤكد المبلغ المعدود، ولا تعني أنك تتحمل النقص.',
        style: Texts.body.copyWith(color: context.palette.muted),
      ),
    _HowItWasCounted(closing),
  ];
}

String _differenceName(OwnCashClosing closing) => closing.difference < 0 ? 'ناقص' : 'زائد';

/// المبلغ الذي تُفتح الشاشة من أجله
class _BigSum extends StatelessWidget {
  const _BigSum(this.label, this.amount, {this.align = CrossAxisAlignment.start});
  final String label;
  final int amount;
  final CrossAxisAlignment align;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      crossAxisAlignment: align,
      children: [
        Text(label, style: Texts.body.copyWith(color: context.palette.muted)),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            formatNumber(amount),
            style: Texts.figure.copyWith(fontSize: 54, height: 1.2),
          ),
        ),
      ],
    ),
  );
}

/// قبل العدّ: كم يضع أمام المحاسب، ومن أين جاء الرقم
class _ToHandIn extends StatelessWidget {
  const _ToHandIn(this.day, this.team);
  final CourierDay day;
  final CourierTeam? team;

  @override
  Widget build(BuildContext context) {
    final cash = CashSplit(day, team);
    final CashSplit(:commission, :withOthers, :rest) = cash;
    // السيرفر لا يفتح العدّ قبل أن ينتهي يوم كل من خرج منهم
    final stillOut = team.out.map((one) => one.courierName);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 18,
      children: [
        Ticket(
          stub: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              FactLine('النقد معك', formatNumber(cash.inPocket)),
              if (withOthers > 0) FactLine('مع من يعمل معك', formatNumber(withOthers)),
              if (commission > 0) FactLine('عمولتك', '− ${formatNumber(commission)}'),
              if (rest > 0) FactLine('وتسلّم ${cash.toMain}', formatNumber(rest)),
            ],
          ),
          children: [
            _BigSum('سلّم ${cash.toWhom}', cash.amount),
            if (commission > 0)
              Text(
                'بعد أن تأخذ عمولتك ${formatNumber(commission)}.',
                style: Texts.body.copyWith(color: context.palette.muted),
              ),
          ],
        ),
        if (stillOut.isNotEmpty)
          Notice('لا يُعدّ نقدك قبل أن ينتهي يوم ${stillOut.join(' و')}.', tone: Tone.warn),
        Text(
          cash.isAllForMain
              ? 'يُعدّ عند المحاسب مع نقده، وبعدها لا يبقى عليك شيء.'
              : 'يعدّه أمامك. إذا طابق انتهى يومك وحده، وإذا بقي فرق يظهر هنا لتجيب.',
          textAlign: TextAlign.center,
          style: Texts.body.copyWith(color: Palette.onHeroMuted),
        ),
      ],
    );
  }
}

class _Closed extends StatelessWidget {
  const _Closed(this.closing);
  final OwnCashClosing closing;

  @override
  Widget build(BuildContext context) {
    final OwnCashClosing(:difference, :commission, :counted) = closing;
    final left = formatNumber(difference.abs());
    final handedIn = formatNumber(counted);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 22,
      children: [
        Milestone(
          'انتهى يومك',
          stamp: const Stamp.of(LucideIcons.moon, tone: Tone.warn),
          text: switch (difference) {
            0 => 'طابق نقدك المطلوب. نراك غداً.',
            < 0 => 'لا يُخصم منك شيء قبل أن تُسمع ويصدر القرار.',
            _ => 'الزائد محفوظ حتى يُعرف صاحبه.',
          },
        ),
        Ticket(
          stub: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              FactLine('عدّه', closing.cashierName),
              if (difference < 0) FactLine('الناقص $left', 'فُتحت به قضية'),
              if (difference > 0) FactLine('الزائد', left),
              if (commission > 0) FactLine('سلّمت للمحاسب', handedIn),
            ],
          ),
          children: [
            commission > 0
                ? StubAmount('عمولتك اليوم', formatNumber(commission))
                : StubAmount('سلّمت للمحاسب', handedIn),
          ],
        ),
      ],
    );
  }
}

class _HowItWasCounted extends StatelessWidget {
  const _HowItWasCounted(this.closing);
  final OwnCashClosing closing;

  @override
  Widget build(BuildContext context) => Disclosure(
    'كيف حُسب المطلوب؟',
    children: [
      AmountLine('من شحناتك (${closing.shipments})', closing.owed),
      if (closing.commission > 0) AmountLine('عمولتك التي أخذتها', -closing.commission),
    ],
  );
}
