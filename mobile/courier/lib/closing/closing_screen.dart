import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import 'cash_step.dart';
import 'parcels_step.dart';

/// إقفال اليوم: الشحنات أمام الشاهد، ثم النقد عند المحاسب
class ClosingScreen extends ConsumerStatefulWidget {
  const ClosingScreen({super.key});

  @override
  ConsumerState<ClosingScreen> createState() => _ClosingScreenState();
}

class _ClosingScreenState extends ConsumerState<ClosingScreen> {
  /// الشاهد والمحاسب يعملان على شاشاتهم والمندوب واقف أمامهم
  static const _every = Duration(seconds: 15);
  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // القسم المخفي يبقى حياً، ولا يسأل السيرفر
    final isShown = TickerMode.valuesOf(context).enabled;
    if (!isShown) {
      _timer?.cancel();
      _timer = null;
    } else {
      _timer ??= Timer.periodic(_every, (_) => ref.read(daySyncProvider.notifier).now());
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final day = ref.watch(workDayProvider);
    return switch (day?.server.state) {
      DayState.working => ParcelsStep(day!),
      DayState.closed => CashStep(day!.server),
      _ => const AppScreen(
        title: 'إقفال اليوم',
        children: [
          AppCard(children: [Text('يبدأ الإقفال بعد أن توافق على قائمة اليوم وتعمل بها.')]),
        ],
      ),
    };
  }
}
