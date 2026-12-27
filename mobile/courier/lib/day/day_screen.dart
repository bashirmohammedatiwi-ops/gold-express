import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../stop/stop_screen.dart';
import 'closed_day.dart';
import 'current_stop.dart';
import 'day_sync.dart';
import 'morning.dart';
import 'road_end.dart';
import 'work_day.dart';

/// دربي: موافقة الصباح، ثم الزبون الذي أمامه، ثم نهاية الدرب
class DayScreen extends ConsumerWidget {
  const DayScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider);
    if (day == null) return const _FirstDay();
    return switch (day.server.state) {
      DayState.notStarted => Morning(day),
      DayState.closed => ClosedDay(day),
      DayState.working || DayState.unknown => switch (ref.watch(currentStopProvider)) {
        // كل زبون شاشة جديدة، فلا تنتقل إليها ضغطة الذي قبله
        final stop? => StopScreen(stop.number, isCurrent: true, key: ValueKey(stop.number)),
        null => RoadEnd(day),
      },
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
