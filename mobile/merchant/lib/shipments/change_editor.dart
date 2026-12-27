import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'asking_change.dart';

/// القيمة الجديدة تُكتب مكان القديمة، ومعها رمز صاحب الحساب إذا احتاجته
class ChangeEditor extends ConsumerStatefulWidget {
  const ChangeEditor(this.shipment, this.option, {super.key, required this.onClose});
  final OwnShipment shipment;
  final OwnChangeOption option;
  final VoidCallback onClose;

  @override
  ConsumerState<ChangeEditor> createState() => _ChangeEditorState();
}

class _ChangeEditorState extends ConsumerState<ChangeEditor> with Submitting, AskingChange {
  late final _value = TextEditingController(
    text: switch (widget.option.kind) {
      ChangeKind.address => widget.shipment.address,
      ChangeKind.note => widget.shipment.notes ?? '',
      _ => '',
    },
  );
  final _code = TextEditingController();
  String? _day;

  /// من أين الرمز، وآخر رقمين من الهاتف الذي وصله. null قبل طلبه
  OwnerCodeSent? _sent;

  bool get _needsCode => widget.option.way == ChangeWay.ownerCode;

  @override
  void dispose() {
    _value.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    final path = '/merchant-app/shipments/${widget.shipment.number}/change-code';
    late OwnerCodeSent sent;
    final isSent = await submit(
      () async => sent = OwnerCodeSent.fromJson(await ref.read(apiProvider).post(path)),
    );
    if (isSent && mounted) setState(() => _sent = sent);
  }

  Future<void> _save({bool toStaff = false}) async {
    final kind = widget.option.kind;
    final isDone = await askChange(
      widget.shipment,
      kind,
      kind == ChangeKind.date ? _day : _value.text.trim(),
      code: _needsCode && !toStaff ? _code.text : null,
      toStaff: toStaff,
    );
    if (isDone) widget.onClose();
  }

  @override
  Widget build(BuildContext context) {
    final OwnChangeOption(:kind, :way, :why) = widget.option;
    final isPhone = kind == ChangeKind.phone || kind == ChangeKind.phone2;
    return ListenableBuilder(
      listenable: Listenable.merge([_value, _code]),
      builder: (context, _) {
        final isWritten = switch (kind) {
          ChangeKind.date => _day != null,
          _ when isPhone => _value.text.length == 11,
          _ => _value.text.trim().isNotEmpty,
        };
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            if (kind == ChangeKind.date)
              DayField(
                'الموعد الجديد',
                day: _day,
                from: widget.shipment.dates.from,
                until: widget.shipment.dates.until,
                error: errorOf('value') ?? errorOf('postponedTo'),
                onChanged: (day) => setState(() => _day = day),
              )
            else
              AppField(
                isPhone ? 'الرقم الجديد' : kind.label,
                controller: _value,
                kind: isPhone ? FieldKind.phone : FieldKind.text,
                autofocus: true,
                error: errorOf('value'),
                hint: kind == ChangeKind.address
                    ? 'داخل ${widget.shipment.areaName ?? 'المنطقة نفسها'}. منطقة أخرى يراجعها موظف'
                    : null,
              ),
            if (why != null) Notice(why, tone: Tone.warn),
            if (_needsCode) ..._codeSteps(isWritten: isWritten),
            ?failureNotice,
            Row(
              spacing: 10,
              children: [
                Expanded(
                  child: AppButton(
                    way == ChangeWay.staff ? 'اطلب التغيير' : 'أكد التغيير',
                    kind: ButtonKind.gold,
                    isBusy: isBusy,
                    onPressed: isWritten && (!_needsCode || _code.text.length == 6) ? _save : null,
                  ),
                ),
                Expanded(
                  child: AppButton('إلغاء', kind: ButtonKind.plain, onPressed: widget.onClose),
                ),
              ],
            ),
          ],
        );
      },
    );
  }

  List<Widget> _codeSteps({required bool isWritten}) => [
    if (_sent case OwnerCodeSent(:final from, :final tail))
      AppField(
        from == CodeSource.app
            ? 'الرمز من تطبيق المصادقة'
            : 'الرمز الذي وصل هاتف صاحب الحساب، وآخره $tail',
        controller: _code,
        kind: FieldKind.code,
        error: errorOf('code'),
      )
    else
      AppButton('أؤكده برمز', kind: ButtonKind.plain, isBusy: isBusy, onPressed: _sendCode),
    AppButton(
      'بلا رمز، حوّله لموظف',
      kind: ButtonKind.quiet,
      onPressed: isWritten && !isBusy ? () => _save(toStaff: true) : null,
    ),
  ];
}
