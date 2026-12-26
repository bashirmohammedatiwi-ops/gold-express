import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import '../shipments/asking_change.dart';
import '../shipments/shipment_changes.dart';
import '../shipments/shipment_data.dart';

/// المبلغ في ملف الشحنة، وتغييره في مكانه بعد استلامها، وآخر ما جرى فيه
class AmountRow extends StatefulWidget {
  const AmountRow(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  State<AmountRow> createState() => _AmountRowState();
}

class _AmountRowState extends State<AmountRow> {
  bool _isEditing = false;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:codAmount, :amount) = widget.shipment;
    if (_isEditing && amount.mayAsk) {
      return _AmountEditor(widget.shipment, onClose: () => setState(() => _isEditing = false));
    }
    final change = widget.shipment.changeOf(ChangeKind.amount);
    // البطاقة أعلى الشاشة تقول الطلب نفسه
    final said = amount.ask == null && change == null ? amount.text : null;
    final isPlain = amount.tone == OwnTone.plain;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LineRow(
          label: 'المبلغ من الزبون',
          title: codAmount == 0 ? 'مدفوعة مسبقاً' : formatNumber(codAmount),
          note: isPlain ? said : null,
          aside: amount.mayAsk
              ? IconButton(
                  tooltip: 'غيّر المبلغ',
                  icon: Icon(LucideIcons.pencil, size: 21, color: context.palette.link),
                  onPressed: () => setState(() => _isEditing = true),
                )
              : null,
        ),
        if (change != null) ChangeNote(widget.shipment, change),
        if (said != null && !isPlain)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Notice(said, tone: amount.tone == OwnTone.waiting ? Tone.warn : Tone.bad),
          ),
      ],
    );
  }
}

class _AmountEditor extends ConsumerStatefulWidget {
  const _AmountEditor(this.shipment, {required this.onClose});
  final OwnShipment shipment;
  final VoidCallback onClose;

  @override
  ConsumerState<_AmountEditor> createState() => _AmountEditorState();
}

class _AmountEditorState extends ConsumerState<_AmountEditor> with Submitting {
  final _amount = TextEditingController();

  /// نفسه عند إعادة المحاولة، فلا يُسجل طلبان
  final String _requestId = const Uuid().v4();

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    late OwnShipment after;
    final isDone = await submit(() async {
      after = OwnShipment.fromJson(
        await ref.read(apiProvider).post(
          '/merchant-app/shipments/${widget.shipment.number}/amount',
          {'requestId': _requestId, 'amount': int.parse(digitsOf(_amount.text))},
        ),
      );
    });
    if (!mounted || !isDone) return;
    refreshShipments(ref);
    if (after.amount.text case final text?) showToast(context, text);
    widget.onClose();
  }

  @override
  Widget build(BuildContext context) {
    final approves = ref.watch(nowProvider).can(MemberPower.amountApprove);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          AppField(
            'المبلغ الجديد',
            controller: _amount,
            kind: FieldKind.amount,
            autofocus: true,
            error: errorOf('amount'),
            hint: 'هو الآن ${formatNumber(widget.shipment.codAmount)}. اكتب 0 إذا دفع لك',
            onChanged: (_) => setState(() {}),
          ),
          if (!approves) const Notice('يتغير بعد موافقة مديرك أو صاحب الحساب', tone: Tone.warn),
          ?failureNotice,
          Row(
            spacing: 10,
            children: [
              Expanded(
                child: AppButton(
                  approves ? 'أكد التغيير' : 'اطلب الموافقة',
                  // بطاقة الموافقة فيها الذهبي إذا ظهرت
                  kind: widget.shipment.amount.ask == null ? ButtonKind.gold : ButtonKind.brand,
                  isBusy: isBusy,
                  onPressed: _amount.text.isEmpty ? null : _save,
                ),
              ),
              Expanded(
                child: AppButton('إلغاء', kind: ButtonKind.plain, onPressed: widget.onClose),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
