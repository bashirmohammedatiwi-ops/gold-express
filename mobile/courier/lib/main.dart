import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'router.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  // في المتصفح لا يعرف التطبيق أن قارئ شاشة يعمل، فيُفتح له دائماً
  SemanticsBinding.instance.ensureSemantics();
  runApp(const ProviderScope(child: CourierApp()));
}

class CourierApp extends ConsumerWidget {
  const CourierApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      DahabApp(title: 'مندوب ذهب اكسبرس', router: ref.watch(routerProvider), look: Look.route);
}
