import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'old_balance_data.dart';

/// ما الصحيح في هذا السطر. null في due لشحنة لم يجدها في كشفه
Future<Objection?> askForObjection(BuildContext context, {OwnDue? due, String? label}) =>
    showSheet<Objection>(
      context,
      title: due == null ? 'شحنة ليست في كشفي' : 'ما الصحيح في «$label»؟',
      child: _Objection(due),
    );

class _Objection extends StatefulWidget {
  const _Objection(this.due);
  final OwnDue? due;

  @override
  State<_Objection> createState() => _ObjectionState();
}

class _ObjectionState extends State<_Objection> {
  static const _shortestNote = 5;

  final _number = TextEditingController();
  final _amount = TextEditingController();
  final _note = TextEditingController();

  @override
  void dispose() {
    for (final field in [_number, _amount, _note]) {
      field.dispose();
    }
    super.dispose();
  }

  int? get _written => widget.due?.amount;
  bool get _isDebt => (_written ?? 0) < 0;

  /// يُكتب موجباً، وما عليه يُرسل سالباً
  int? get _said {
    final typed = int.tryParse(digitsOf(_amount.text));
    return typed == null || !_isDebt ? typed : 0 - typed;
  }

  bool get _isReady =>
      _said != null &&
      _said != (_written ?? 0) &&
      _note.text.trim().length >= _shortestNote &&
      (widget.due != null || _number.text.trim().isNotEmpty);

  void _keep() => Navigator.pop(
    context,
    Objection(
      dueId: widget.due?.id,
      oldNumber: widget.due == null ? _number.text.trim() : null,
      said: _said!,
      note: _note.text.trim(),
    ),
  );

  @override
  Widget build(BuildContext context) {
    void onChanged(String _) => setState(() {});
    final written = _written;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        if (written != null)
          Text(
            _isDebt
                ? 'كتبنا أن عليك ${formatNumber(written.abs())}.'
                : 'كتبنا أن لك ${formatNumber(written)}.',
          )
        else
          AppField(
            'رقمها على ملصقها أو وصلها القديم',
            controller: _number,
            kind: FieldKind.link,
            onChanged: onChanged,
          ),
        AppField(
          _isDebt ? 'كم عليك فعلاً؟' : 'كم لك فعلاً؟',
          controller: _amount,
          kind: FieldKind.amount,
          hint: switch (written) {
            null => 'بعد خصم الأجرة',
            < 0 => 'اكتب 0 إذا لا شيء عليك',
            _ => null,
          },
          onChanged: onChanged,
        ),
        AppField(
          'كيف تعرف ذلك؟',
          controller: _note,
          lines: 3,
          hint: 'مثال: عندي وصل رقم 81',
          onChanged: onChanged,
        ),
        AppButton('أضفه إلى اعتراضي', onPressed: _isReady ? _keep : null),
      ],
    );
  }
}
