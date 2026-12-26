import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'session.dart';
import 'sign_out.dart';

/// دخل بكلمة مؤقتة يعرفها مديره، فيختار كلمته هو
class NewPasswordScreen extends ConsumerStatefulWidget {
  const NewPasswordScreen({super.key});

  @override
  ConsumerState<NewPasswordScreen> createState() => _NewPasswordScreenState();
}

class _NewPasswordScreenState extends ConsumerState<NewPasswordScreen> with Submitting {
  final _current = TextEditingController();
  final _next = TextEditingController();

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    super.dispose();
  }

  void _save() => submit(
    () =>
        ref.read(sessionProvider.notifier).changePassword(current: _current.text, next: _next.text),
  );

  @override
  Widget build(BuildContext context) => Welcome(
    title: 'اختر كلمة سر لك',
    text: 'الكلمة التي أعطاها المدير مؤقتة.',
    children: [
      AppCard(
        spacing: 16,
        children: [
          AppField(
            'الكلمة المؤقتة',
            controller: _current,
            kind: FieldKind.password,
            error: errorOf('currentPassword'),
          ),
          AppField(
            'كلمة السر الجديدة',
            controller: _next,
            kind: FieldKind.password,
            isNew: true,
            hint: '$passwordMin أحرف على الأقل',
            error: errorOf('newPassword'),
            onSubmitted: _save,
          ),
          ?failureNotice,
          AppButton('احفظ وابدأ', isBusy: isBusy, onPressed: _save),
        ],
      ),
      const SignOutButton(),
    ],
  );
}
