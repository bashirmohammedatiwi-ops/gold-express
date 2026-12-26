import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'me.dart';

/// أول دخول، ونسيان كلمة السر: من يثبت هاتفه يختار كلمة جديدة ويدخل
class PasswordForm extends ConsumerStatefulWidget {
  const PasswordForm({super.key, required this.phone});
  final TextEditingController phone;

  @override
  ConsumerState<PasswordForm> createState() => _PasswordFormState();
}

class _PasswordFormState extends ConsumerState<PasswordForm> with Submitting {
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _isCodeSent = false;

  @override
  void dispose() {
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _sendCode() => submit(() async {
    await ref.read(apiProvider).post('/merchant-app/auth/code', {'phone': widget.phone.text});
    if (mounted) setState(() => _isCodeSent = true);
  });

  Future<void> _choose() => submit(() async {
    await ref.read(apiProvider).post('/merchant-app/auth/password', {
      'phone': widget.phone.text,
      'code': _code.text,
      'password': _password.text,
    });
    if (mounted) ref.invalidate(meProvider);
  });

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 16,
    children: _isCodeSent
        ? [
            // لا نقول إن كان الرقم معروفاً، فلا يُجرَّب ليُعرف من يعمل عندنا
            Notice('إذا كان ${widget.phone.text} مسجلاً عندنا وصله رمز الآن.'),
            AppField(
              'الرمز',
              controller: _code,
              kind: FieldKind.code,
              autofocus: true,
              error: errorOf('code'),
            ),
            AppField(
              'كلمة السر الجديدة',
              controller: _password,
              kind: FieldKind.password,
              isNew: true,
              error: errorOf('password'),
              onSubmitted: _choose,
            ),
            ?failureNotice,
            AppButton('احفظ وادخل', isBusy: isBusy, onPressed: _choose),
            AppButton('أرسل رمزاً آخر', kind: ButtonKind.quiet, onPressed: _sendCode),
          ]
        : [
            AppField(
              'رقم الموبايل',
              controller: widget.phone,
              kind: FieldKind.phone,
              error: errorOf('phone'),
              onSubmitted: _sendCode,
            ),
            ?failureNotice,
            AppButton('أرسل الرمز', isBusy: isBusy, onPressed: _sendCode),
          ],
  );
}
