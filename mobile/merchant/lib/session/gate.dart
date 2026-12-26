import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'login_screen.dart';
import 'me.dart';
import 'place_screen.dart';

class Gate extends ConsumerWidget {
  const Gate({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    if (!me.hasValue) {
      return Scaffold(
        body: Center(
          child: Loaded(me, onRetry: () => ref.invalidate(meProvider), builder: (_) => child),
        ),
      );
    }
    return switch (me.value) {
      null => const LoginScreen(),
      MemberMe(:final current?) => ProviderScope(
        overrides: [nowProvider.overrideWithValue(current)],
        child: child,
      ),
      _ => const PlaceScreen(),
    };
  }
}
