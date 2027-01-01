import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'money_data.dart';
import 'ready_money.dart';

/// الدفعة التي لم تنتهِ: أين صارت، ومن طلبها. وما أوقفناه ينتظر جواب صاحب الحساب
class OpenRequest extends ConsumerStatefulWidget {
  const OpenRequest(this.payout, {super.key, required this.money});
  final OwnPayout payout;
  final OwnMoney money;

  @override
  ConsumerState<OpenRequest> createState() => _OpenRequestState();
}

class _OpenRequestState extends ConsumerState<OpenRequest> with Submitting {
  Future<void> _answer(String step) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/payouts/${widget.payout.id}/$step'),
    );
    if (!mounted) return;
    refreshMoney(ref);
    if (!isDone) showToast(context, failure?.message ?? '');
  }

  /// لمسة واحدة بالخطأ لا تُضيع دوره: من يطلب بعدها ينتظر الرد من أوله
  Future<void> _askCancel() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'تلغي طلب المبلغ؟',
      child: Builder(
        builder: (sheet) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            const Text('يبقى مالك في حسابك. وإن طلبته مرة ثانية يبدأ انتظار الرد من جديد.'),
            AppButton(
              'نعم، ألغه',
              kind: ButtonKind.danger,
              onPressed: () => Navigator.pop(sheet, true),
            ),
            AppButton('لا', kind: ButtonKind.plain, onPressed: () => Navigator.pop(sheet)),
          ],
        ),
      ),
    );
    if ((isSure ?? false) && mounted) await _answer('cancel');
  }

  @override
  Widget build(BuildContext context) {
    final payout = widget.payout;
    final amount = formatNumber(payout.amount);
    if (payout.ownerBy case final until?) return _paused(payout, amount, formatMoment(until));
    return AppCard(
      tone: CardTone.waiting,
      spacing: 12,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('طلبت من الفرع', style: Texts.body.copyWith(color: context.palette.muted)),
            BigAmount(payout.amount),
          ],
        ),
        NumberedSteps(_steps(payout)),
        AppButton(
          'اعرض هذه الطلبات',
          kind: ButtonKind.plain,
          isSmall: true,
          onPressed: () => context.push('/money/statements/${payout.id}'),
        ),
        if (payout.mayCancel)
          AppButton(
            'ألغِ طلب المبلغ',
            kind: ButtonKind.plain,
            isBusy: isBusy,
            onPressed: _askCancel,
          ),
        Text(
          payout.mayCancel ? 'تطلب غيره بعد أن يُدفع هذا أو تلغيه.' : 'تطلب غيره بعد أن يُدفع هذا.',
          textAlign: TextAlign.center,
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }

  /// null: لم يسجل صاحب الحساب أحداً
  String? get _receivers {
    final names = widget.money.destination.receivers;
    return names.isEmpty ? null : names.join('، أو ');
  }

  /// الخطوة التي نحن فيها. الأولى مضت بوصول طلبه
  int get _at => switch (widget.payout.status) {
    PayoutStatus.approved || PayoutStatus.out => 2,
    _ => 1,
  };

  StepMark _markAt(int index) => index < _at
      ? StepMark.done
      : index == _at
      ? StepMark.now
      : StepMark.later;

  List<NumberedStep> _steps(OwnPayout payout) => [
    switch (payout.askedByName) {
      final name? => NumberedStep(
        'وصل طلب المبلغ',
        state: StepMark.done,
        note: 'طلبه $name، ${formatMoment(payout.at)}',
      ),
      null => NumberedStep('أعددناه لك', state: StepMark.done, note: formatMoment(payout.at)),
    },
    NumberedStep(
      _at > 1 ? 'وافقنا عليه' : 'يراجعه الفرع',
      state: _markAt(1),
      note: switch (payout.replyBy) {
        final until? when _at == 1 => 'نرد عليك حتى ${formatMoment(until)}',
        _ => null,
      },
    ),
    NumberedStep(
      switch (payout) {
        OwnPayout(status: PayoutStatus.out) => 'خرج به من يسلّمه إليك',
        OwnPayout(method: PayoutMethod.sent) => 'نرسله إليك نقداً من ${widget.money.branchName}',
        _ => 'تستلمه نقداً من ${widget.money.branchName}',
      },
      state: _markAt(2),
      note: switch (_receivers) {
        null => 'لمن يحضر، باسمه في هويته',
        final names => 'باسم $names، ومعه هويته',
      },
    ),
  ];

  Widget _paused(OwnPayout payout, String amount, String until) => AppCard(
    tone: CardTone.waiting,
    children: [
      Text('أوقفنا طلب $amount', style: Texts.strong),
      Text(
        'طُلب من حساب ${payout.askedByName}، ولم تعد للحساب صلاحية المال. لا يُدفع قبل تأكيد صاحب الحساب.',
      ),
      FactRow('المبلغ', amount),
      FactRow('المستلم', _receivers ?? 'من يحضر، باسمه في هويته'),
      Text('بلا رد يُلغى وحده $until، ويعود المبلغ متاحاً.', style: Texts.small),
      // قد يكون فيه سرقة، فلا يدفعه لون إلى أحد الزرين
      if (payout.mayConfirm)
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton(
                'أكّده',
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: () => _answer('confirm'),
              ),
            ),
            Expanded(
              child: AppButton(
                'ألغِه',
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: () => _answer('cancel'),
              ),
            ),
          ],
        ),
    ],
  );
}
