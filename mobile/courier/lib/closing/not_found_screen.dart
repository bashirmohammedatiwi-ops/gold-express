import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import '../help/which_stop.dart';

/// عند إنهاء اليوم لا يجد واحدة من التي يجب أن تكون معه
class NotFoundScreen extends ConsumerWidget {
  const NotFoundScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => WhichStop(
    title: 'أي شحنة لا تجدها؟',
    stops: ref.watch(workDayProvider)?.toShow ?? const [],
    confirm: 'لم أجدها',
    onBack: () => context.go('/day/closing'),
    onSend: (number) async {
      await ref.read(apiProvider).post('/shipments/$number/operations', {
        'requestId': const Uuid().v4(),
        'operation': 'report_missing',
        'note': 'لم يجدها المندوب عند إنهاء يومه',
      });
      await ref.read(daySyncProvider.notifier).now();
      if (context.mounted) context.go('/day/closing');
    },
  );
}
