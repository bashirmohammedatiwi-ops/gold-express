import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/order_row.dart';
import '../shipments/order_screen.dart';
import '../shipments/shipment_data.dart';

/// مبلغ جديد لشحنة استلمناها. من لا يوافق على المبالغ يطلب، ويوافق غيره
class AmountChange extends ConsumerStatefulWidget {
  const AmountChange(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  ConsumerState<AmountChange> createState() => _AmountChangeState();
}

class _AmountChangeState extends ConsumerState<AmountChange> with Submitting {
  static const _format = DigitsOnly(9, isGrouped: true);
  final _amount = TextEditingController();

  /// نفسه عند إعادة المحاولة، فلا يُسجل طلبان
  final String _requestId = const Uuid().v4();

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  int? get _typed => int.tryParse(digitsOf(_amount.text));
  void _redraw() => setState(() => failure = null);

  Future<void> _save(int amount) async {
    late OwnShipment after;
    final isDone = await submit(() async {
      after = OwnShipment.fromJson(
        await ref.read(apiProvider).post(
          '/merchant-app/shipments/${widget.shipment.number}/amount',
          {'requestId': _requestId, 'amount': amount},
        ),
      );
    });
    if (!mounted || !isDone) return;
    refreshShipments(ref);
    if (after.amount.text case final text?) showToast(context, text);
    context.pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:codAmount, :fee, :recipientName, :number) = widget.shipment;
    final approves = ref.watch(nowProvider).can(MemberPower.amountApprove);
    final typed = _typed;
    final wanted = typed == null ? null : priceText(typed);
    return AppScreen(
      title: 'المبلغ الجديد',
      subtitle: '${recipientName ?? number}، الآن ${priceText(codAmount)}. اكتب 0 إذا دفع لك',
      onBack: () => backToOrders(context),
      footer: [
        AppButton(
          switch (wanted) {
            null => approves ? 'غيّر المبلغ' : 'اطلب الموافقة',
            _ when approves => 'غيّره إلى $wanted',
            _ => 'اطلب الموافقة على $wanted',
          },
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: typed == null ? null : () => _save(typed),
        ),
      ],
      children: [
        HoldToPaste(
          _amount,
          format: _format,
          onChanged: _redraw,
          child: SizedBox(
            height: 64,
            child: FittedBox(
              child: Text(
                _amount.text.isEmpty ? '0' : _amount.text,
                style: Texts.figure.copyWith(
                  fontSize: 52,
                  color: _amount.text.isEmpty ? context.palette.controlLine : null,
                ),
              ),
            ),
          ),
        ),
        Text(
          errorOf('amount') ??
              failure?.message ??
              (typed == null
                  ? 'المبلغ من الزبون، ومعه أجرة التوصيل'
                  : _outcome(typed, fee, approves: approves)),
          textAlign: TextAlign.center,
          style: Texts.body.copyWith(
            color: failure == null ? context.palette.muted : context.palette.bad,
          ),
        ),
        TypingPad(_amount, format: _format, onChanged: _redraw),
      ],
    );
  }

  String _outcome(int typed, int? fee, {required bool approves}) => switch (fee) {
    _ when !approves => 'يتغير بعد موافقة مديرك أو صاحب الحساب',
    null => 'بدل ${priceText(widget.shipment.codAmount)}',
    final fee when typed == 0 => 'أجرة التوصيل ${formatNumber(fee)} تُحسب عليك',
    final fee when typed < fee => belowFeeText(fee, typed),
    final fee => 'يصلك ${formatNumber(typed - fee)}',
  };
}
