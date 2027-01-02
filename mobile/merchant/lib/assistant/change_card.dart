import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../help/help_data.dart';
import '../session/me.dart';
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
  bool get _isByPassword => ref.watch(codeSourceProvider).value == CodeSource.password;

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
    if (isDone && isConfirmed) _end();
  }

  Future<void> _drop() async {
    final isDone = await submit(() => ref.read(apiProvider).dropCard(widget.change.id));
    if (isDone) _end();
  }

  void _end() {
    if (!mounted) return;
    refreshShipments(ref);
    refreshTickets(ref);
    widget.onDone();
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
        ..._values(change, isOpen: isOpen),
        if (isOpen && change.why != null) Text(change.why!, style: Texts.small),
        ?failureNotice,
        ...switch (change.state) {
          AssistantChangeState.proposed => _buttons(change),
          AssistantChangeState.sent => [
            Notice(
              ['أرسلنا التغيير', ?change.outcome].join('، '),
              tone: change.isPending ? Tone.warn : Tone.good,
            ),
          ],
          _ => [const Notice('تركته، والطلب كما هو')],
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
            _needsCode && !_isByPassword ? 'أكد برمز' : 'أكد',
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
        _isByPassword ? 'حوّله لموظف' : 'بلا رمز، حوّله لموظف',
        kind: ButtonKind.quiet,
        onPressed: isBusy ? null : () => _confirm(toStaff: true),
      ),
  ];

  /// «غداً، الاثنين 28 كانون الأول»: من يفتح المحادثة بعد يومين لا يخطئ اليوم
  static String _dayWithDate(String isoDay) {
    final near = formatDay(isoDay);
    final full = formatFullDay(isoDay);
    return full.contains(near) ? full : '$near، $full';
  }

  static List<Widget> _values(AssistantChange change, {required bool isOpen}) {
    final AssistantChange(:kind, :before, :after) = change;
    String shown(String value) => switch (kind) {
      ChangeKind.date => _dayWithDate(value),
      ChangeKind.phone || ChangeKind.phone2 => formatPhone(value),
      _ => value,
    };
    // ما ينتظر المندوب أو موظفاً لم يتغير بعد
    final name = isOpen
        ? 'يصير'
        : change.isPending
        ? 'المطلوب'
        : 'صار';
    final isStill = isOpen || change.isPending;
    return [
      if (after != null && (before != null || kind == ChangeKind.date))
        FactRow(isStill ? 'الآن' : 'كان', before == null ? 'بلا موعد محدد' : shown(before)),
      if (after != null) FactRow(name, shown(after)),
    ];
  }
}
