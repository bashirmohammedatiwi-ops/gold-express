import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'session.dart';

class SignOutButton extends ConsumerStatefulWidget {
  const SignOutButton({super.key, this.label = 'خروج', this.kind = ButtonKind.quiet});
  final String label;
  final ButtonKind kind;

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
        widget.label,
        icon: LucideIcons.logOut,
        kind: widget.kind,
        isBusy: isBusy,
        onPressed: () => submit(ref.read(sessionProvider.notifier).leave),
      ),
    ],
  );
}
