import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'closed_day.dart';
import 'day_sync.dart';
import 'morning.dart';
import 'visit_list.dart';
import 'work_day.dart';

/// التوصيل: موافقة الصباح، ثم القائمة حتى الإقفال
class DayScreen extends ConsumerWidget {
  const DayScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider);
    if (day == null) return const _FirstDay();
    return switch (day.server.state) {
      DayState.notStarted => Morning(day),
      DayState.closed => ClosedDay(day),
      DayState.working || DayState.unknown => VisitList(day),
    };
  }
}

/// أول فتح: لا قائمة في الهاتف بعد
class _FirstDay extends ConsumerWidget {
  const _FirstDay();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final failure = ref.watch(daySyncProvider);
    return Scaffold(
      body: Center(
        child: Loaded<Object?>(
          failure == null ? const AsyncLoading() : AsyncError(failure, StackTrace.empty),
          onRetry: ref.read(daySyncProvider.notifier).now,
          builder: (_) => const SizedBox.shrink(),
        ),
      ),
    );
  }
}
