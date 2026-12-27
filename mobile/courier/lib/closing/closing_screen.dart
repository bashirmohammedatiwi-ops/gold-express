import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/while_shown.dart';
import '../day/work_day.dart';
import 'cash_step.dart';
import 'parcels_step.dart';

/// إقفال اليوم: الشحنات أمام الشاهد، ثم النقد عند المحاسب
class ClosingScreen extends ConsumerStatefulWidget {
  const ClosingScreen({super.key});

  @override
  ConsumerState<ClosingScreen> createState() => _ClosingScreenState();
}

class _ClosingScreenState extends ConsumerState<ClosingScreen> with WhileShown {
  @override
  Duration get every => const Duration(seconds: 15);

  @override
  void onEach() => ref.read(daySyncProvider.notifier).now();

  @override
  Widget build(BuildContext context) {
    final day = ref.watch(workDayProvider);
    return switch (day?.server.state) {
      DayState.working => ParcelsStep(day!),
      DayState.closed => CashStep(day!.server),
      _ => AppScreen(
        title: 'إقفال اليوم',
        onBack: () => context.go('/account'),
        children: const [
          AppCard(children: [Text('يبدأ الإقفال بعد أن توافق على قائمة اليوم وتعمل بها.')]),
        ],
      ),
    };
  }
}
