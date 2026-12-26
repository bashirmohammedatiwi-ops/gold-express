import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'report.dart';

/// المبلغ التقريبي يكفي. الناقص فعلاً يُعرف عند عدّ نقده
class LostCashForm extends ConsumerStatefulWidget {
  const LostCashForm({super.key});

  @override
  ConsumerState<LostCashForm> createState() => _LostCashFormState();
}

class _LostCashFormState extends ConsumerState<LostCashForm> with Submitting {
  final _amount = TextEditingController();
  final _place = TextEditingController();
  bool _isMissing = false;

  @override
  void dispose() {
    _amount.dispose();
    _place.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final amount = int.tryParse(digitsOf(_amount.text)) ?? 0;
    setState(() => _isMissing = amount == 0);
    if (_isMissing) return;
    final place = _place.text.trim();
    final isSent = await submit(
      () => ref
          .read(reporterProvider)
          .send(CourierReportKind.cash, amount: amount, place: place.isEmpty ? null : place),
    );
    if (!isSent || !mounted) return;
    _amount.clear();
    _place.clear();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      AppField(
        'كم تقريباً؟',
        controller: _amount,
        kind: FieldKind.amount,
        error: _isMissing ? 'اكتب المبلغ التقريبي' : null,
      ),
      AppField('آخر مكان كان معك', controller: _place),
      AppButton('افتح القضية', isBusy: isBusy, onPressed: _send),
    ],
  );
}
