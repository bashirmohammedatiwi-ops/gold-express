import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/shipment_data.dart';

/// أين وصل ما طُلب، ومعه التراجع ما دام ممكناً
class ChangeNote extends ConsumerStatefulWidget {
  const ChangeNote(this.shipment, this.change, {super.key});
  final OwnShipment shipment;
  final OwnChange change;

  @override
  ConsumerState<ChangeNote> createState() => _ChangeNoteState();
}

class _ChangeNoteState extends ConsumerState<ChangeNote> with Submitting {
  Future<void> _withdraw() async {
    final path = '/merchant-app/shipments/${widget.shipment.number}/changes/${widget.change.id}';
    final isDone = await submit(() => ref.read(apiProvider).post('$path/withdraw'));
    if (!mounted) return;
    refreshShipments(ref);
    if (isDone) showToast(context, 'ألغيت التغيير');
  }

  @override
  Widget build(BuildContext context) {
    final change = widget.change;
    final isWaiting = change.tone == OwnTone.waiting;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        Notice(
          '${change.kind.label}: ${[inOrderWords(change.text), if (isWaiting) ?_valuesOf(widget.shipment, change)].join('. ')}',
          tone: isWaiting ? Tone.warn : Tone.bad,
          action: change.mayWithdraw
              ? AppButton(
                  'ألغِ التغيير',
                  kind: ButtonKind.quiet,
                  isSmall: true,
                  isBusy: isBusy,
                  onPressed: _withdraw,
                )
              : null,
        ),
        ?failureNotice,
      ],
    );
  }
}

/// الظاهر في السطر قيمة الشحنة الآن. الأخرى تُقال هنا: القديمة لما نُفذ، والمطلوبة لما ينتظر قراراً
String? _valuesOf(OwnShipment shipment, OwnChange change) {
  final now = switch (change.kind) {
    ChangeKind.date => shipment.postponedTo,
    ChangeKind.address => shipment.address,
    ChangeKind.phone => shipment.recipientPhone,
    ChangeKind.phone2 => shipment.recipientPhone2,
    ChangeKind.note => shipment.notes,
    ChangeKind.amount => '${shipment.codAmount}',
    _ => null,
  };
  final isApplied = change.after == now;
  final other = isApplied ? change.before : change.after;
  if (other == null) return null;
  final shown = switch (change.kind) {
    ChangeKind.date => formatDay(other),
    ChangeKind.amount => formatNumber(int.parse(other)),
    ChangeKind.phone || ChangeKind.phone2 => formatPhone(other),
    _ => other,
  };
  return isApplied ? 'كان: $shown' : 'المطلوب: $shown';
}
