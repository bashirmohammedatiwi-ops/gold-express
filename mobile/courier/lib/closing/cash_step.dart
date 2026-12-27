import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_header.dart';
import '../day/day_sync.dart';

/// نقده عند المحاسب: إذا طابق أُقفل وحده، وإذا بقي فرق أجاب هنا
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
  Widget build(BuildContext context) {
    final closing = widget.day.cashClosing;
    return AppScreen(
      title: 'إقفال اليوم',
      subtitle: '2 من 2: النقد',
      onBack: () => context.go('/account'),
      actions: [
        if (closing == null)
          DayDownload(widget.day.courierId)
        else
          DownloadAction('cash-closing', filters: {'id': closing.id}),
      ],
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        ?failureNotice,
        if (closing != null && closing.canAnswer) ...[
          // الخطأ في العدّ أكثر من النقص، فيُعاد أولاً. ولا ذهب على قبول الفرق
          AppButton(
            'عدّوا مرة ثانية',
            isBusy: isBusy,
            onPressed: () => _answer(closing, ClosingAnswer.recount),
          ),
          AppButton(
            'العدّ صحيح',
            kind: ButtonKind.plain,
            onPressed: isBusy ? null : () => _answer(closing, ClosingAnswer.agreed),
          ),
        ],
      ],
      children: switch (closing) {
        null => [_before(widget.day)],
        OwnCashClosing(closedAt: null) => _difference(closing),
        _ => [_Closed(closing), _HowItWasCounted(closing)],
      },
    );
  }

  Widget _before(CourierDay day) => AppCard(
    tone: day.cash == 0 ? CardTone.good : CardTone.plain,
    children: day.cash == 0
        ? const [Text('أُقفل يومك', style: Texts.strong), Text('لا نقد عليك. نراك غداً.')]
        : [
            AmountLine('سلّم للمحاسب', day.cash - day.commission, isMain: true),
            if (day.commission > 0) Text('بعد أن تأخذ عمولتك ${formatNumber(day.commission)}.'),
            const Text('يعدّه أمامك. إذا طابق أُقفل يومك وحده، وإذا بقي فرق يظهر هنا لتجيب.'),
          ],
  );

  List<Widget> _difference(OwnCashClosing closing) => [
    _Counted(closing),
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
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
    _HowItWasCounted(closing),
  ];
}

String _differenceName(OwnCashClosing closing) => closing.difference < 0 ? 'ناقص' : 'زائد';

class _Counted extends StatelessWidget {
  const _Counted(this.closing);
  final OwnCashClosing closing;

  @override
  Widget build(BuildContext context) => AppCard(
    children: [
      AmountLine('المطلوب', closing.expected),
      AmountLine('عدّه ${closing.cashierName}', closing.counted),
      AmountLine(
        _differenceName(closing),
        closing.difference.abs(),
        isMain: true,
        isDifference: true,
      ),
    ],
  );
}

class _Closed extends StatelessWidget {
  const _Closed(this.closing);
  final OwnCashClosing closing;

  @override
  Widget build(BuildContext context) {
    final difference = formatNumber(closing.difference.abs());
    return AppCard(
      tone: CardTone.good,
      children: [
        Icon(LucideIcons.check, size: 40, color: context.palette.good),
        const Text('أُقفل يومك', textAlign: TextAlign.center, style: Texts.title),
        Text(switch (closing.difference) {
          0 => 'سلّمت ${formatNumber(closing.counted)}، وطابق المطلوب.',
          < 0 =>
            'سُلّم ${formatNumber(closing.counted)}، والناقص $difference فُتحت به قضية. '
                'لا يُخصم منك شيء قبل أن تُسمع ويصدر القرار.',
          _ => 'سُلّم ${formatNumber(closing.counted)}، والزائد $difference محفوظ حتى يُعرف صاحبه.',
        }, textAlign: TextAlign.center),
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
