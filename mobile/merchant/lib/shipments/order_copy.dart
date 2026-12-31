import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

Future<void> copyOf(BuildContext context, String label, String value) async {
  try {
    await Clipboard.setData(ClipboardData(text: value));
    if (context.mounted) showToast(context, 'نُسخ $label');
  } on PlatformException {
    if (context.mounted) showToast(context, 'تعذّر النسخ. حاول مرة أخرى');
  }
}

/// النسخ فعل صريح لكل معلومة، ولا يُعرض محتوى الحافظة في رسالة التأكيد.
class OrderCopy extends StatelessWidget {
  const OrderCopy(this.label, this.value, {super.key});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: 'نسخ $label',
    constraints: const BoxConstraints.tightFor(width: 48, height: 48),
    icon: Icon(LucideIcons.copy, color: context.palette.link, size: 20),
    onPressed: () => copyOf(context, label, value),
  );
}
