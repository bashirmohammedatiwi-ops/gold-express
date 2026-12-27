import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

/// كلمة يعطيها صاحب الحساب لموظفه ما دامت الرسائل مغلقة. تظهر مرة، وتنتهي بعد يوم أو أول دخول
class TemporaryPassword extends StatelessWidget {
  const TemporaryPassword(this.password, {super.key, required this.name});
  final String password;
  final String name;

  Future<void> _copy(BuildContext context) async {
    await Clipboard.setData(ClipboardData(text: password));
    if (context.mounted) showToast(context, 'نُسخت');
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      Text('أعطِ $name هذه الكلمة الآن. لا تظهر مرة ثانية، وتنتهي بعد يوم.'),
      Row(
        spacing: 12,
        children: [
          Expanded(
            child: Text(
              password,
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.right,
              style: Texts.figure.copyWith(fontSize: 26),
            ),
          ),
          AppButton(
            'انسخ',
            icon: LucideIcons.copy,
            kind: ButtonKind.plain,
            isSmall: true,
            onPressed: () => _copy(context),
          ),
        ],
      ),
      Text('الدخول برقم الهاتف وبها، ثم تُختار كلمة لا تعرفها أنت.', style: Texts.small),
    ],
  );
}
