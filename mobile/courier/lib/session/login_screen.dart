import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'session.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> with Submitting {
  final _phone = TextEditingController();
  final _password = TextEditingController();

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  void _enter() => submit(
    () => ref.read(sessionProvider.notifier).enter(phone: _phone.text, password: _password.text),
  );

  @override
  Widget build(BuildContext context) => Welcome(
    title: 'أهلاً بك',
    text: 'قائمة يومك، زبوناً بعد زبون.',
    children: [
      AppCard(
        spacing: 16,
        children: [
          AppField(
            'رقم الموبايل',
            controller: _phone,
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
          ?failureNotice,
          AppButton('دخول', isBusy: isBusy, onPressed: _enter),
          Text(
            'أول مرة، أو نسيت كلمة السر؟ مدير فرعك يعطيك كلمة مؤقتة.',
            textAlign: TextAlign.center,
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
        ],
      ),
    ],
  );
}
