import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'training.dart';
import 'ui/theme.dart';

/// يُسأل السيرفر مرة. وبلا إنترنت يُعاد السؤال حتى يجيب، والتطبيق يعمل قبله
final serverProvider = FutureProvider<Json>(
  (ref) => ref.watch(apiProvider).get('/health'),
  retry: (_, _) => const Duration(seconds: 30),
);

/// تطبيق حقيقي أمام سيرفر التدريب يضيع عمل يومه، وتطبيق تدريب أمام الحقيقي يسلّم شحنات الناس.
/// إذا اختلفا يقف قبل أن يكتب شيئاً
class SameServer extends ConsumerWidget {
  const SameServer({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final server = ref.watch(serverProvider).value;
    if (server == null || server['isTraining'] == isTraining) return child;
    return Material(
      color: context.palette.panel,
      child: const SafeArea(
        child: Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              isTraining
                  ? 'هذا تطبيق التدريب، والسيرفر حقيقي. احذفه وثبّت التطبيق الحقيقي.'
                  : 'هذا السيرفر نسخة التدريب، والتطبيق حقيقي. اطلب من فرعك التطبيق الصحيح.',
              style: Texts.body,
              textAlign: TextAlign.center,
            ),
          ),
        ),
      ),
    );
  }
}
