import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/kept_line.dart';
import 'activation_steps.dart';
import 'approval_step.dart';
import 'code_step.dart';
import 'forgot_password.dart';
import 'lost_app.dart';
import 'me.dart';

enum _Step { enter, forgot, password, link, linkCode, linked, code, approval, lostApp }

/// الدخول خطوة بعد خطوة. السيرفر يقول ما بقي: كلمة بدل المؤقتة، أو ربط تطبيق المصادقة، أو رمز
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _phone = TextEditingController();
  final _password = TextEditingController();
  _Step _step = _Step.enter;

  /// آخر ما قاله السيرفر. سر التطبيق يبقى حتى يُكتب أول رمز منه
  MemberLogin? _left;

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  void _go(_Step step) => setState(() => _step = step);

  /// يخرج إلى أول شاشة، ويبقى رقمه مكتوباً
  void _restart() => setState(() {
    _password.clear();
    _left = null;
    _step = _Step.enter;
  });

  Future<void> _send({String? code, String? newPassword}) async {
    final left = MemberLogin.fromJson(
      await ref.read(apiProvider).post('/merchant-app/auth/login', {
        'phone': _phone.text,
        'password': _password.text,
        'code': ?code,
        'newPassword': ?newPassword,
      }),
    );
    if (!mounted) return;
    if (newPassword != null) _password.text = newPassword;
    if (left.needsPassword) return _next(left, _Step.password);
    if (left.setup != null) return _next(left, _Step.link);
    if (left.needsCode) return _next(left, _Step.code);
    if (left.needsApproval) return _next(left, _Step.approval);
    // دخل. من ربط تطبيقه الآن يعرف ما بقي عليه قبل أن يغادر الفرع
    _step == _Step.linkCode ? _go(_Step.linked) : ref.invalidate(meProvider);
  }

  void _next(MemberLogin left, _Step step) => setState(() {
    _left = left;
    _step = step;
  });

  void _back() => switch (_step) {
    _Step.linkCode => _go(_Step.link),
    _Step.lostApp => _go(_left!.needsApproval ? _Step.approval : _Step.code),
    _ => _restart(),
  };

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: _step == _Step.enter || _step == _Step.linked,
    onPopInvokedWithResult: (didPop, _) => didPop ? null : _back(),
    child: switch (_step) {
      _Step.enter => _EnterScreen(
        phone: _phone,
        password: _password,
        onSend: _send,
        onForgot: () => _go(_Step.forgot),
      ),
      _Step.forgot => ForgotPassword(phone: _phone, onBack: _back),
      _Step.password => NewPasswordStep(
        linksApp: _left!.linksApp,
        onSave: (password) => _send(newPassword: password),
        onBack: _back,
      ),
      _Step.link => LinkAppStep(_left!.setup!, onLinked: () => _go(_Step.linkCode), onBack: _back),
      _Step.linkCode => CodeStep(
        title: 'اكتب الرمز من التطبيق',
        subtitle: '3 من 3',
        below: const StepsLine(activationSteps, at: 2),
        text: 'الأرقام الستة تحت «ذهب اكسبرس». إذا تغيّرت اكتب الجديدة.',
        action: 'فعّل',
        onSend: (code) => _send(code: code),
        onBack: _back,
      ),
      _Step.linked => LinkedStep(onDone: () => ref.invalidate(meProvider)),
      _Step.code => _codeStep(),
      _Step.approval => ApprovalStep(onAsk: _send, onLost: () => _go(_Step.lostApp), onBack: _back),
      _Step.lostApp => LostApp(onBack: _back, linksApp: !_left!.needsApproval),
    },
  );

  Widget _codeStep() {
    final isFromApp = _left!.codeFrom == CodeSource.app;
    return CodeStep(
      title: 'اكتب الرمز',
      subtitle: 'هذا الجهاز جديد على حسابك',
      text: isFromApp
          ? 'افتح تطبيق المصادقة، واكتب الرمز تحت «ذهب اكسبرس».'
          : 'أرسلنا رمزاً إلى ${formatPhone(_phone.text)}.',
      action: 'ادخل',
      onSend: (code) => _send(code: code),
      onBack: _back,
      other: isFromApp
          ? (label: 'ضاع هاتفي، أو حذفت التطبيق', run: () async => _go(_Step.lostApp))
          : (
              label: 'أرسل رمزاً جديداً',
              run: () async {
                await _send();
                if (mounted) showToast(context, 'أرسلنا رمزاً جديداً');
              },
            ),
    );
  }
}

class _EnterScreen extends StatefulWidget {
  const _EnterScreen({
    required this.phone,
    required this.password,
    required this.onSend,
    required this.onForgot,
  });
  final TextEditingController phone;
  final TextEditingController password;
  final Future<void> Function() onSend;
  final VoidCallback onForgot;

  @override
  State<_EnterScreen> createState() => _EnterScreenState();
}

class _EnterScreenState extends State<_EnterScreen> with Submitting {
  void _enter() => submit(widget.onSend);

  @override
  Widget build(BuildContext context) => Welcome(
    text: 'طلباتك ومالك في مكان واحد.',
    footer: [
      AppButton('دخول', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _enter),
      AppButton('أول مرة، أو نسيت كلمة السر', kind: ButtonKind.plain, onPressed: widget.onForgot),
    ],
    children: [
      const KeptHere(sentWhen: 'وتُرسل عندما يدخل من كتبها.'),
      AppCard(
        spacing: 16,
        children: [
          AppField(
            'رقم الموبايل',
            controller: widget.phone,
            kind: FieldKind.phone,
            error: errorOf('phone'),
          ),
          AppField(
            'كلمة السر',
            controller: widget.password,
            kind: FieldKind.password,
            error: errorOf('password'),
            onSubmitted: _enter,
          ),
          ?failureNotice,
        ],
      ),
    ],
  );
}
