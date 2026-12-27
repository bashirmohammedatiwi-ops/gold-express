import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../help/help_data.dart';
import '../shipments/shipment_data.dart';
import '../team/owner_code.dart';
import 'assistant_data.dart';

/// تغيير جهزه المساعد. قيمه من الشحنة نفسها، ولا يحدث شيء قبل «أكد»
class ChangeCard extends ConsumerStatefulWidget {
  const ChangeCard(this.change, {super.key, required this.onDone, this.isMain = true});
  final AssistantChange change;
  final VoidCallback onDone;

  /// الزر الذهبي لبطاقة واحدة في الشاشة
  final bool isMain;

  @override
  ConsumerState<ChangeCard> createState() => _ChangeCardState();
}

class _ChangeCardState extends ConsumerState<ChangeCard> with Submitting {
  bool get _needsCode => widget.change.way == ChangeWay.ownerCode;

  Future<void> _confirm({bool toStaff = false}) async {
    final AssistantChange(:id, :kind, :number) = widget.change;
    final api = ref.read(apiProvider);
    var isConfirmed = true;
    final isDone = await submit(() async {
      if (_needsCode && !toStaff) {
        isConfirmed = await confirmWithCode(
          context,
          ref,
          why: '${kind.label} يحتاج موافقة صاحب الحساب',
          shipment: number,
          save: (code) => api.confirmCard(id, code: code),
        );
      } else {
        await api.confirmCard(id, toStaff: toStaff);
      }
    });
    if (isDone && isConfirmed) _end('أرسلنا التغيير');
  }

  Future<void> _drop() async {
    final isDone = await submit(() => ref.read(apiProvider).dropCard(widget.change.id));
    if (isDone) _end('تركناه، والشحنة كما هي');
  }

  void _end(String said) {
    if (!mounted) return;
    refreshShipments(ref);
    refreshTickets(ref);
    widget.onDone();
    showToast(context, said);
  }

  @override
  Widget build(BuildContext context) {
    final change = widget.change;
    final isOpen = change.state == AssistantChangeState.proposed;
    return AppCard(
      tone: isOpen ? CardTone.waiting : CardTone.plain,
      children: [
        Text(change.kind.label, style: Texts.title),
        Text(
          [change.recipientName ?? change.number, ?change.areaName].join('، '),
          style: Texts.small,
        ),
        ..._values(change),
        if (isOpen && change.why != null) Text(change.why!, style: Texts.small),
        ?failureNotice,
        ...switch (change.state) {
          AssistantChangeState.proposed => _buttons(change),
          AssistantChangeState.sent => [
            Row(children: [Pill(change.outcome ?? 'أُرسل', tone: PillTone.good)]),
          ],
          _ => [
            const Row(children: [Pill('تركته', tone: PillTone.plain)]),
          ],
        },
      ],
    );
  }

  List<Widget> _buttons(AssistantChange change) => [
    Row(
      spacing: 10,
      children: [
        Expanded(
          child: AppButton(
            _needsCode ? 'أكد برمز' : 'أكد',
            kind: widget.isMain ? ButtonKind.gold : ButtonKind.brand,
            isBusy: isBusy,
            onPressed: _confirm,
          ),
        ),
        Expanded(
          child: AppButton('اتركه', kind: ButtonKind.plain, onPressed: isBusy ? null : _drop),
        ),
      ],
    ),
    if (_needsCode)
      AppButton(
        'بلا رمز، حوّله لموظف',
        kind: ButtonKind.quiet,
        onPressed: isBusy ? null : () => _confirm(toStaff: true),
      ),
  ];

  static List<Widget> _values(AssistantChange change) {
    final AssistantChange(:kind, :before, :after) = change;
    String shown(String value) => switch (kind) {
      ChangeKind.date => formatDay(value),
      ChangeKind.phone || ChangeKind.phone2 => formatPhone(value),
      _ => value,
    };
    return [
      if (after != null) Text(shown(after), style: Texts.strong),
      if (after != null && before != null) Text('كان: ${shown(before)}', style: Texts.small),
    ];
  }
}
