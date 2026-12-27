import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'money_data.dart';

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

  @override
  Widget build(BuildContext context) {
    final payout = widget.payout;
    final amount = formatNumber(payout.amount);
    if (payout.ownerBy case final until?) return _paused(payout, amount, formatMoment(until));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        AppCard.rows([
          LineRow(
            title: 'طلب $amount',
            note: 'الكشف ${payout.id}',
            onTap: () => context.push('/money/statements/${payout.id}'),
          ),
          for (final (index, step) in _steps(payout).indexed) _StepRow(step, at: _at, index: index),
        ]),
        if (payout.mayCancel) _cancel('ألغِ الطلب'),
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

  List<_Step> _steps(OwnPayout payout) => [
    switch (payout.askedByName) {
      final name? => (
        icon: LucideIcons.check,
        title: 'وصل طلبك',
        note: 'طلبه $name، ${formatMoment(payout.at)}',
      ),
      null => (icon: LucideIcons.check, title: 'أعددناه لك', note: formatMoment(payout.at)),
    },
    (
      icon: LucideIcons.hourglass,
      title: _at > 1 ? 'وافقنا عليه' : 'يراجعه الفرع',
      note: switch (payout.replyBy) {
        final until? when _at == 1 => 'نرد حتى ${formatMoment(until)}',
        _ => null,
      },
    ),
    (
      icon: LucideIcons.handCoins,
      title: switch (payout) {
        OwnPayout(status: PayoutStatus.out) => 'خرج به من يسلّمه إليك',
        OwnPayout(method: PayoutMethod.sent) => 'نرسله إليك من ${widget.money.branchName}',
        _ => 'تستلمه من ${widget.money.branchName}',
      },
      note: switch (_receivers) {
        null => 'لمن يحضر، باسمه في هويته',
        final names => 'باسم $names',
      },
    ),
  ];

  Widget _cancel(String label) =>
      AppButton(label, kind: ButtonKind.plain, isBusy: isBusy, onPressed: () => _answer('cancel'));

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
            Expanded(child: _cancel('ألغِه')),
          ],
        ),
    ],
  );
}

typedef _Step = ({IconData icon, String title, String? note});

class _StepRow extends StatelessWidget {
  const _StepRow(this.step, {required this.at, required this.index});
  final _Step step;
  final int at;
  final int index;

  @override
  Widget build(BuildContext context) => LineRow(
    title: step.title,
    note: step.note,
    mark: index < at
        ? const DiamondIcon(LucideIcons.check, tone: Tone.good)
        : DiamondIcon(step.icon, tone: index == at ? Tone.warn : Tone.neutral),
  );
}
