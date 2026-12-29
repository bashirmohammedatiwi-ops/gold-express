import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../shipments/area_field.dart';
import '../shipments/customer_lookup.dart';
import '../shipments/shipment_form.dart';
import 'customer_score.dart';
import 'step_frame.dart';

/// ما قرأناه من الرسالة، سطراً سطراً. الناقص يظهر هنا قبل أن يُسأل عنه
class ReadingStep extends ConsumerWidget {
  const ReadingStep(
    this.form, {
    super.key,
    required this.message,
    required this.onNext,
    required this.onEdit,
    required this.onBack,
  });
  final ShipmentForm form;
  final String message;
  final VoidCallback onNext;
  final VoidCallback onEdit;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final score = form.isPhoneReady
        ? ref.watch(customerLookupProvider(form.phone.text)).value?.score
        : null;
    final area = form.area;
    final address = form.address.text.trim();
    final amount = form.codAmount;
    final rows = [
      ('الهاتف', form.isPhoneReady ? formatPhone(form.phone.text) : null),
      ('الاسم', form.name.text.trim().isEmpty ? null : form.name.text),
      ('المنطقة', area == null ? null : areaText(area)),
      ('أقرب نقطة دالة', address.isEmpty ? null : address),
      (
        'المبلغ',
        switch (amount) {
          null => null,
          0 => 'مدفوعة',
          final amount => formatNumber(amount),
        },
      ),
    ];
    final missing = [
      for (final (label, value) in rows)
        if (value == null) label,
    ];
    final isWhole = missing.isEmpty;
    return StepFrame(
      at: 0,
      subtitle: isWhole ? 'راجع بيانات الرسالة قبل المتابعة' : 'ينقصنا ${missing.join('، ')}',
      onBack: onBack,
      footer: [
        AppButton(
          isWhole ? 'صحيح، التالي' : 'أكمل الناقص',
          kind: ButtonKind.gold,
          onPressed: onNext,
        ),
        if (form.isPhoneReady) AppButton('أعدّلها', kind: ButtonKind.plain, onPressed: onEdit),
      ],
      children: [
        if (!isShortPhone(context))
          AppCard(children: [Text(message.trim(), maxLines: 4, overflow: TextOverflow.ellipsis)]),
        AppCard.rows([
          for (final (label, value) in rows)
            LineRow(
              title: value ?? 'لم نجده في الرسالة',
              note: label,
              mark: value == null
                  ? const DiamondIcon(LucideIcons.pencil, tone: Tone.warn)
                  : const DiamondIcon(LucideIcons.check, tone: Tone.good),
            ),
        ]),
        if (score != null && score.orders > 0) AppCard.rows([CustomerScoreLine(score)]),
      ],
    );
  }
}
