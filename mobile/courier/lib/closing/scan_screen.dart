import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';

/// يمسح ما يبقى معه واحدة بعد أخرى
class ScanScreen extends ConsumerWidget {
  const ScanScreen({super.key});

  Future<String> _show(WidgetRef ref, String code) async {
    final shown = await ref.read(apiProvider).post('/courier-app/shown', {'code': code});
    final number = shown['number'] as String;
    if (!ref.context.mounted) return '';
    final name = ref.read(workDayProvider)?.stopOf(number)?.name ?? number;
    await ref.read(daySyncProvider.notifier).now();
    return '$name تبقى معك';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider);
    final done = day?.shown.length ?? 0;
    final left = day?.toShow.length ?? 0;
    return AppScreen(
      title: 'امسح ما يبقى معك',
      subtitle: '$done من ${done + left}',
      isBlue: true,
      onBack: () => context.go('/day/closing'),
      footer: [
        AppButton(
          left == 0 ? 'تم، أكمل إنهاء يومك' : 'انتهيت الآن',
          kind: left == 0 ? ButtonKind.gold : ButtonKind.plain,
          onPressed: () => context.go('/day/closing'),
        ),
      ],
      children: [
        LabelReader(
          hint: 'وجّه الكاميرا إلى خطوط الملصق، واحدة واحدة.',
          onRead: (code) => _show(ref, code),
        ),
      ],
    );
  }
}
