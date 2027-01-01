import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'router.dart';
import 'shipments/kept_sender.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // في المتصفح لا يعرف التطبيق أن قارئ شاشة يعمل، فيُفتح له دائماً
  SemanticsBinding.instance.ensureSemantics();
  runApp(
    ProviderScope(
      overrides: [sayProvider.overrideWithValue(inOrderWords)],
      child: const MerchantApp(),
    ),
  );
}

class MerchantApp extends ConsumerWidget {
  const MerchantApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => KeptSender(
    child: DahabApp(title: 'ذهب اكسبرس للتجار', router: ref.watch(routerProvider)),
  );
}
