import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'login_screen.dart';
import 'new_password_screen.dart';
import 'session.dart';
import 'sign_out.dart';

class Gate extends ConsumerWidget {
  const Gate({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (!session.hasValue) {
      return Scaffold(
        body: Center(
          child: Loaded(
            session,
            onRetry: () => ref.invalidate(sessionProvider),
            builder: (_) => child,
          ),
        ),
      );
    }
    return switch (session.value) {
      null => const LoginScreen(),
      final me when me.isCourier => ProviderScope(
        overrides: [courierProvider.overrideWithValue(me.user)],
        child: child,
      ),
      StaffMe(stage: SignInStage.changePassword) => const NewPasswordScreen(),
      _ => const Welcome(
        title: 'هذا الحساب ليس لمندوب',
        text: 'عمله في لوحة التحكم.',
        children: [
          AppCard(children: [SignOutButton()]),
        ],
      ),
    };
  }
}
