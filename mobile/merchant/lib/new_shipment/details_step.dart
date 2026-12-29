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
    required this.errorOf,
    required this.onChanged,
    required this.onBack,
  });
  final ShipmentForm form;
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
      DetailFields(form, errorOf: errorOf, onChanged: onChanged),
    ],
  );
}
