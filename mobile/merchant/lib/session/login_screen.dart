import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'me.dart';
import 'password_form.dart';
import 'welcome.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _phone = TextEditingController();
  bool _isChoosingPassword = false;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  void _switch() => setState(() => _isChoosingPassword = !_isChoosingPassword);

  @override
  Widget build(BuildContext context) => _isChoosingPassword
      ? Welcome(
          title: 'اختر كلمة سر',
          text: 'نرسل رمزاً إلى هاتفك المسجل عندنا، ثم تختار كلمتك.',
          children: [
            PasswordForm(phone: _phone),
            AppButton('رجوع إلى الدخول', kind: ButtonKind.quiet, onPressed: _switch),
          ],
        )
      : Welcome(
          title: 'أهلاً بك',
          text: 'شحناتك ومالك في مكان واحد.',
          children: [
            _LoginForm(phone: _phone),
            AppButton('أول مرة، أو نسيت كلمة السر', kind: ButtonKind.quiet, onPressed: _switch),
          ],
        );
}

class _LoginForm extends ConsumerStatefulWidget {
  const _LoginForm({required this.phone});
  final TextEditingController phone;

  @override
  ConsumerState<_LoginForm> createState() => _LoginFormState();
}

class _LoginFormState extends ConsumerState<_LoginForm> with Submitting {
  final _password = TextEditingController();
  final _code = TextEditingController();

  /// الجهاز جديد، وصل رمز إلى الهاتف
  bool _needsCode = false;

  @override
  void dispose() {
    _password.dispose();
    _code.dispose();
    super.dispose();
  }

  /// بلا رمز على جهاز جديد يعني: أرسل رمزاً
  Future<bool> _send({String? code}) => submit(() async {
    final answer = await ref.read(apiProvider).post('/merchant-app/auth/login', {
      'phone': widget.phone.text,
      'password': _password.text,
      'code': ?code,
    });
    if (!mounted) return;
    if (MemberLogin.fromJson(answer).needsCode) return setState(() => _needsCode = true);
    ref.invalidate(meProvider);
  });

  void _enter() => _send(code: _needsCode ? _code.text : null);

  Future<void> _sendAgain() async {
    _code.clear();
    if (await _send() && mounted) showToast(context, 'أرسلنا رمزاً جديداً');
  }

  void _back() => setState(() {
    _code.clear();
    failure = null;
    _needsCode = false;
  });

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 16,
    children: [
      if (_needsCode) ...[
        Notice('هذا جهاز جديد. أرسلنا رمزاً إلى ${widget.phone.text}.'),
        AppField(
          'الرمز',
          controller: _code,
          kind: FieldKind.code,
          autofocus: true,
          error: errorOf('code'),
          onSubmitted: _enter,
        ),
      ] else ...[
        AppField(
          'رقم الموبايل',
          controller: widget.phone,
          kind: FieldKind.phone,
          error: errorOf('phone'),
        ),
        AppField(
          'كلمة السر',
          controller: _password,
          kind: FieldKind.password,
          error: errorOf('password'),
          onSubmitted: _enter,
        ),
      ],
      ?failureNotice,
      AppButton(_needsCode ? 'تأكيد' : 'دخول', isBusy: isBusy, onPressed: _enter),
      if (_needsCode) ...[
        AppButton(
          'أرسل رمزاً جديداً',
          kind: ButtonKind.quiet,
          isBusy: isBusy,
          onPressed: _sendAgain,
        ),
        AppButton('رجوع', kind: ButtonKind.quiet, onPressed: _back),
      ],
    ],
  );
}
