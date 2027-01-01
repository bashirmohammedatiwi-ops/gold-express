import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/kept_shipments.dart';
import 'me.dart';

class SignOutButton extends ConsumerStatefulWidget {
  const SignOutButton({super.key});

  @override
  ConsumerState<SignOutButton> createState() => _SignOutButtonState();
}

class _SignOutButtonState extends ConsumerState<SignOutButton> with Submitting {
  Future<void> _leave() => submit(() async {
    await ref.read(apiProvider).post('/merchant-app/auth/logout');
    if (mounted) await ref.read(meProvider.notifier).again();
  });

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      ?failureNotice,
      if (ref.watch(keptHereProvider) case final kept when kept.isNotEmpty)
        Notice(
          'طلبات لم تُرسل بعد: ${kept.length}. تبقى في هذا الهاتف حتى تدخل منه.',
          tone: Tone.warn,
        ),
      AppButton(
        'خروج',
        icon: LucideIcons.logOut,
        kind: ButtonKind.quiet,
        isBusy: isBusy,
        onPressed: _leave,
      ),
    ],
  );
}
