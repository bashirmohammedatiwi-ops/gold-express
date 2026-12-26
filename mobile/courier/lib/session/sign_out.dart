import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'session.dart';

class SignOutButton extends ConsumerStatefulWidget {
  const SignOutButton({super.key});

  @override
  ConsumerState<SignOutButton> createState() => _SignOutButtonState();
}

class _SignOutButtonState extends ConsumerState<SignOutButton> with Submitting {
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      ?failureNotice,
      AppButton(
        'خروج',
        icon: LucideIcons.logOut,
        kind: ButtonKind.quiet,
        isBusy: isBusy,
        onPressed: () => submit(ref.read(sessionProvider.notifier).leave),
      ),
    ],
  );
}
