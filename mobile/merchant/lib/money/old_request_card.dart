import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'old_balance_data.dart';

/// تصحيح ينقص رصيده القديم، أو شحنة وُجدت ونقول إنها له. لا يُكتب شيء قبل جوابه
class OldRequestCard extends ConsumerStatefulWidget {
  const OldRequestCard(this.request, {super.key, required this.balance, required this.isFirst});
  final OwnOpeningRequest request;

  /// رصيده القديم الآن، ليعرف ماذا يبقى منه إذا وافق
  final int balance;
  final bool isFirst;

  @override
  ConsumerState<OldRequestCard> createState() => _OldRequestCardState();
}

class _OldRequestCardState extends ConsumerState<OldRequestCard> with Submitting {
  Future<void> _answer({required bool agree}) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/opening/requests/${widget.request.id}', {
        'agree': agree,
      }),
    );
    if (!mounted || !isDone) return;
    refreshOldBalance(ref);
    showToast(context, agree ? 'سجّلنا موافقتك' : 'لم توافق، فلا يتغير شيء');
  }

  @override
  Widget build(BuildContext context) {
    final OwnOpeningRequest(:shipment, :amount, :reason) = widget.request;
    return AppCard(
      tone: CardTone.waiting,
      children: [
        Text(
          shipment == null
              ? 'نريد أن ننقص ${formatNumber((amount ?? 0).abs())} من رصيدك'
              : 'هل الشحنة ${shipment.oldNumber} لك؟',
          style: Texts.strong,
        ),
        if (shipment != null)
          Text(
            shipment.wasPaid
                ? 'مبلغها ${formatNumber(shipment.cash)}، ونقول إنك قبضت ثمنها من قبل. '
                      'إذا وافقت نوصلها ولا ندفعه ثانية.'
                : 'وجدناها بعد النقل، ومبلغها ${formatNumber(shipment.cash)}. إذا وافقت نوصلها '
                      'وتأخذ حقك منها.',
          ),
        Text(reason),
        if (amount != null)
          Text('إذا وافقت يصير رصيدك القديم ${_balanceText(widget.balance + amount)}.'),
        ?failureNotice,
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton(
                'أوافق',
                kind: widget.isFirst ? ButtonKind.gold : ButtonKind.brand,
                isBusy: isBusy,
                onPressed: () => _answer(agree: true),
              ),
            ),
            Expanded(
              child: AppButton(
                'لا أوافق',
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: () => _answer(agree: false),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

String _balanceText(int balance) =>
    balance < 0 ? '${formatNumber(-balance)} عليك' : formatNumber(balance);
