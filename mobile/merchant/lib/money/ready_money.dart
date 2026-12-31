import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'withdrawal.dart';

/// مبلغ البطاقة، وعملته بجانبه
class BigAmount extends StatelessWidget {
  const BigAmount(this.amount, {super.key});
  final int amount;

  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: AlignmentDirectional.centerStart,
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      spacing: 8,
      children: [
        Text(
          formatNumber(amount),
          textDirection: TextDirection.ltr,
          style: Texts.figure.copyWith(fontSize: 38, height: 1.3),
        ),
        Text('دينار', style: Texts.body.copyWith(color: context.palette.muted)),
      ],
    ),
  );
}

/// ما يطلبه الآن، ومن أين جاء. وإذا لم يخرج الآن فلماذا، في مكان الزر نفسه
class ReadyMoney extends ConsumerWidget {
  const ReadyMoney(this.money, {super.key});
  final OwnMoney money;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final withdrawal = withdrawalOf(money, ref.watch(nowProvider));
    final amount = money.available;
    final isOpen = withdrawal == Withdrawal.open;
    return AppCard(
      tone: isOpen ? CardTone.waiting : CardTone.plain,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(switch (money) {
              OwnMoney(payeeName: _?) => 'وصل، ويخرج لشريكك',
              // طلب واحد في كل مرة، فلا نعده بما لا يُطلب
              OwnMoney(open: _?) => 'يبقى لك بعد هذا الطلب',
              _ => 'جاهز لك الآن',
            }, style: Texts.strong),
            BigAmount(amount),
            Text(
              amount == 0
                  ? 'لا مبلغ في الفرع الآن.'
                  : money.early != null
                  ? 'قد يشمل ما دفعناه لك قبل وصول نقده.'
                  : 'وصل نقده إلى ${money.branchName}.',
              style: Texts.body.copyWith(color: context.palette.muted),
            ),
          ],
        ),
        ?_whyNotNow(withdrawal),
        if (isOpen)
          AppButton(
            'اطلب المبلغ',
            icon: LucideIcons.handCoins,
            kind: ButtonKind.gold,
            onPressed: () => context.go(withdrawPath),
          ),
        if (amount > 0)
          AppButton(
            'اعرض هذه الطلبات',
            kind: ButtonKind.plain,
            onPressed: () => context.go('/money/places/${DuePlace.available.code}'),
          ),
      ],
    );
  }

  /// لماذا لا يخرج ماله الآن
  Widget? _whyNotNow(Withdrawal withdrawal) {
    final OwnMoney(:destination, :payeeName, :minimum) = money;
    if (payeeName != null) {
      return Notice('يستلم مالك $payeeName مع مال تجاره، ويدفعه لك هو.');
    }
    if (destination.waiting != null) {
      return const Notice(
        'سجّلت مستلماً جديداً. لا يخرج مال حتى نتصل بك على رقم عقدك ونوافق.',
        tone: Tone.warn,
      );
    }
    if (destination.heldUntil case final until?) {
      return Notice(
        'تغيّر من يستلم مالك أو رقم الحساب، فلا يخرج مال قبل ${formatMoment(until)}.',
        tone: Tone.warn,
      );
    }
    return switch (withdrawal) {
      Withdrawal.tooLittle => Notice('أقل ما تطلبه ${formatNumber(minimum)}، فيبقى لك حتى يزيد.'),
      Withdrawal.noReceiver => const Notice(
        'لم يُسجل من يستلم المال بعد. اطلب من صاحب الحساب أن يسجله من «قواعد متجري».',
      ),
      Withdrawal.open || Withdrawal.closed => null,
    };
  }
}
