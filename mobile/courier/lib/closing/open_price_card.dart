import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';

/// زارها وطلب من التاجر مبلغاً آخر، ثم انتهى اليوم. يعود إليها الآن أو تبقى معه
class OpenPriceCard extends StatelessWidget {
  const OpenPriceCard(this.stop, {super.key, required this.onStays});
  final WorkStop stop;
  final VoidCallback onStays;

  @override
  Widget build(BuildContext context) {
    final shop = stop.stop.merchantName;
    final isApproved = stop.isPromised;
    return AppCard(
      tone: isApproved ? CardTone.good : CardTone.waiting,
      children: [
        Text(switch (stop.stop.askedAmount?.status) {
          AmountStatus.approved => 'وافق $shop لـ ${stop.name}: استلم ${formatNumber(stop.amount)}',
          AmountStatus.waiting => 'ننتظر رد $shop لـ ${stop.name}',
          _ => 'لم يوافق $shop لـ ${stop.name}',
        }, style: Texts.strong),
        Text(isApproved ? 'إذا لم تعد إليه لا تُحسب زيارة.' : 'تُسجل زيارة بسبب اختلاف السعر.'),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton('أعود إليها', onPressed: () => context.go('/day/${stop.number}')),
            ),
            Expanded(
              child: AppButton(
                isApproved ? 'لم نعد بعد الموافقة' : 'تبقى معي',
                kind: ButtonKind.plain,
                onPressed: onStays,
              ),
            ),
          ],
        ),
      ],
    );
  }
}
