import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'money_data.dart';

/// الدفعة التي لم تنتهِ: أين صارت، ومن طلبها. وما أوقفناه ينتظر جواب صاحب الحساب
class OpenRequest extends ConsumerStatefulWidget {
  const OpenRequest(this.payout, {super.key, required this.branchName, this.isFirst = true});
  final OwnPayout payout;
  final String branchName;

  /// لا شيء أعجل منه في الشاشة، فله الزر الذهبي
  final bool isFirst;

  @override
  ConsumerState<OpenRequest> createState() => _OpenRequestState();
}

class _OpenRequestState extends ConsumerState<OpenRequest> with Submitting {
  Future<void> _answer(String step, String done) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/payouts/${widget.payout.id}/$step'),
    );
    if (!mounted) return;
    refreshMoney(ref);
    showToast(context, isDone ? done : failure?.message ?? '');
  }

  @override
  Widget build(BuildContext context) {
    final payout = widget.payout;
    final amount = formatNumber(payout.amount);
    if (payout.ownerBy case final until?) return _paused(payout, amount, formatMoment(until));
    return AppCard(
      tone: payout.status == PayoutStatus.approved ? CardTone.good : CardTone.plain,
      spacing: 4,
      children: [
        Row(
          spacing: 12,
          children: [
            Expanded(child: Text('الكشف ${payout.id}: $amount', style: Texts.strong)),
            Pill(payout.status.label, tone: PillTone.moving),
          ],
        ),
        Text(_whatIsNext(payout)),
        Text(switch (payout.askedByName) {
          final name? => 'طلبه $name، ${formatMoment(payout.at)}',
          null => 'أعددناه لك، ${formatMoment(payout.at)}',
        }, style: Texts.small.copyWith(color: context.palette.muted)),
        if (payout.mayCancel) ...[const SizedBox(height: 6), _cancel('ألغِ الطلب')],
      ],
    );
  }

  String _whatIsNext(OwnPayout payout) => switch (payout) {
    OwnPayout(:final replyBy?) => 'نرد عليك حتى ${formatMoment(replyBy)}.',
    OwnPayout(status: PayoutStatus.out) => 'خرج به من يسلّمه إليك.',
    OwnPayout(method: PayoutMethod.sent) => 'نرسله إليك من ${widget.branchName}.',
    _ => 'استلمه من ${widget.branchName}.',
  };

  Widget _cancel(String label) => AppButton(
    label,
    kind: ButtonKind.plain,
    isBusy: isBusy,
    onPressed: () => _answer('cancel', 'أُلغي، وعاد المبلغ متاحاً'),
  );

  Widget _paused(OwnPayout payout, String amount, String until) => AppCard(
    tone: CardTone.waiting,
    children: [
      Text('أوقفنا طلب $amount', style: Texts.strong),
      Text(
        'طُلب من حساب ${payout.askedByName}، ولم تعد للحساب صلاحية المال. لا يُدفع قبل تأكيد صاحب الحساب.',
      ),
      Text('بلا رد يُلغى وحده $until، ويعود المبلغ متاحاً.', style: Texts.small),
      if (payout.mayConfirm)
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton(
                'أكّده',
                kind: widget.isFirst ? ButtonKind.gold : ButtonKind.brand,
                isBusy: isBusy,
                onPressed: () => _answer('confirm', 'أكّدت الطلب'),
              ),
            ),
            Expanded(child: _cancel('ألغِه')),
          ],
        ),
    ],
  );
}
