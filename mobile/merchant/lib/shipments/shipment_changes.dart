import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'asking_change.dart';
import 'change_editor.dart';
import 'shipment_data.dart';

/// معلومة في ملف الشحنة، وتغييرها في مكانها بقلم بجانبها، وتحتها أين وصل ما طُلب
class ChangeableRow extends StatefulWidget {
  const ChangeableRow(
    this.shipment,
    this.kind, {
    super.key,
    required this.label,
    required this.title,
    this.detail,
    this.action,
  });

  final OwnShipment shipment;
  final ChangeKind kind;
  final String label;
  final String title;
  final String? detail;

  /// زر آخر بجانب القلم
  final Widget? action;

  @override
  State<ChangeableRow> createState() => _ChangeableRowState();
}

class _ChangeableRowState extends State<ChangeableRow> {
  bool _isEditing = false;

  @override
  Widget build(BuildContext context) {
    final ChangeableRow(:shipment, :kind, :label, :title, :detail, :action) = widget;
    final option = shipment.optionOf(kind);
    final change = shipment.changeOf(kind);
    if (_isEditing && option != null) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: ChangeEditor(shipment, option, onClose: () => setState(() => _isEditing = false)),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LineRow(
          label: label,
          title: title,
          detail: detail,
          aside: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              ?action,
              if (option != null)
                IconButton(
                  tooltip: 'غيّر $label',
                  icon: Icon(LucideIcons.pencil, size: 21, color: context.palette.link),
                  onPressed: () => setState(() => _isEditing = true),
                ),
            ],
          ),
        ),
        if (change != null) ChangeNote(shipment, change),
      ],
    );
  }
}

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
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          Notice(
            [change.text, if (isWaiting) ?_valuesOf(widget.shipment, change)].join('. '),
            tone: isWaiting ? Tone.warn : Tone.bad,
          ),
          ?failureNotice,
          if (change.mayWithdraw)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: AppButton(
                'ألغِ التغيير',
                kind: ButtonKind.quiet,
                isSmall: true,
                isBusy: isBusy,
                onPressed: _withdraw,
              ),
            ),
        ],
      ),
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
