import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import 'my_report.dart';
import 'report.dart';
import 'report_status.dart';

/// المبلغ التقريبي يكفي. الناقص فعلاً يُعرف عند عدّ نقده
class LostCashScreen extends ConsumerStatefulWidget {
  const LostCashScreen({super.key});

  @override
  ConsumerState<LostCashScreen> createState() => _LostCashScreenState();
}

class _LostCashScreenState extends ConsumerState<LostCashScreen> with Submitting {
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
  Widget build(BuildContext context) {
    final day = ref.watch(workDayProvider);
    return AppScreen(
      title: 'كم فقدت تقريباً؟',
      onBack: () => context.go('/help'),
      footer: [
        ?failureNotice,
        AppButton('افتح القضية', kind: ButtonKind.danger, isBusy: isBusy, onPressed: _send),
      ],
      children: [
        for (final report in day?.reports ?? const <MyReport>[])
          if (report.kind == CourierReportKind.cash) ReportCard(report),
        AppField(
          'المبلغ التقريبي',
          controller: _amount,
          kind: FieldKind.amount,
          error: _isMissing ? 'اكتب المبلغ التقريبي' : null,
        ),
        AppField('آخر مكان كان معك', controller: _place),
        const Notice('الناقص فعلاً يُعرف عند عدّ نقدك. والبلاغ لا يعني أنك تتحمل المبلغ.'),
      ],
    );
  }
}
