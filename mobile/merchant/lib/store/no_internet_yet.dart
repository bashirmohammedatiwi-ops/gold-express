import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';
import '../tabs.dart';

/// فُتح التطبيق مما في الهاتف ولم يجب السيرفر بعد: ماذا يستطيع الآن، وما الذي ينتظر
class NoInternetYet extends ConsumerWidget {
  const NoInternetYet({super.key, this.text});

  /// في شاشة بعينها. بلا نص: ما يقال في الرئيسية
  final String Function(String since)? text;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final since = ref.watch(openedFromProvider);
    if (since == null) return const SizedBox.shrink();
    final now = ref.watch(nowProvider);
    final said =
        text?.call(since) ??
        [
          'لا إنترنت الآن.',
          if (Section.add.isFor(now)) 'اكتب طلباتك، وتُرسل وحدها حين يرجع.',
          if (Section.money.isFor(now))
            'المال وما ينتظر جوابك يظهران حينها.'
          else
            'الباقي يظهر حينها.',
        ].join(' ');
    return Notice(
      said,
      action: AppButton(
        'حاول الآن',
        kind: ButtonKind.plain,
        isSmall: true,
        onPressed: () => ref.read(meProvider.notifier).confirm(),
      ),
    );
  }
}
