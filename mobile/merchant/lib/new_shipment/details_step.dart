import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

import '../shipments/form_fields.dart';
import '../shipments/shipment_form.dart';
import 'order_presets.dart';
import 'step_frame.dart';

/// ما يُكتب أحياناً. ليست خطوة، ولا يمر بها من لا يحتاجها
class DetailsStep extends StatelessWidget {
  const DetailsStep(
    this.form, {
    super.key,
    this.previous,
    required this.errorOf,
    required this.onChanged,
    required this.onBack,
  });
  final ShipmentForm form;
  final OwnShipment? previous;
  final ErrorOf errorOf;
  final VoidCallback onChanged;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) => StepFrame(
    title: 'تفاصيل أكثر',
    subtitle: 'كلها اختيارية',
    at: null,
    isBlue: false,
    onBack: onBack,
    footer: [AppButton('رجوع إلى المبلغ', onPressed: onBack)],
    children: [
      OrderPresets(form, onChanged: onChanged, error: errorOf('channelId')),
      if (previous case final last? when _canRepeat(last)) _repeat(last),
      DetailFields(form, errorOf: errorOf, onChanged: onChanged),
    ],
  );

  // لا نبدل ما اختاره الموظف أو قرأه من نموذج، ولا ننقل السعر أو بيانات الزبون.
  bool _canRepeat(OwnShipment last) =>
      form.pieces.text == '1' &&
      !form.fragile &&
      form.parcelSize == null &&
      (last.pieces > 1 || last.fragile || last.parcelSize != null) &&
      last.parcelSize != ParcelSize.unknown;

  Widget _repeat(OwnShipment last) => AppCard(
    spacing: 8,
    children: [
      const Text('الطرد السابق', style: Texts.strong),
      Text(
        [
          'عدد القطع ${formatNumber(last.pieces)}',
          if (last.parcelSize case final size?) size.label,
          if (last.fragile) 'قابل للكسر',
        ].join(' · '),
      ),
      AppButton(
        'استخدم هذه المواصفات',
        kind: ButtonKind.plain,
        icon: LucideIcons.package,
        onPressed: () {
          form.pieces.text = last.pieces.toString();
          form.fragile = last.fragile;
          form.parcelSize = last.parcelSize;
          onChanged();
        },
      ),
    ],
  );
}
