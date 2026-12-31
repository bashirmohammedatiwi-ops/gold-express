import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'work_day.dart';

/// الزبون الذي تعرضه الشاشة الأولى. يبقى هو نفسه مهما تجددت القائمة، حتى يسجله أو يخرج منها
class CurrentStop extends Notifier<WorkStop?> {
  @override
  WorkStop? build() {
    final day = ref.watch(workDayProvider);
    final shown = stateOrNull;
    if (day == null || shown == null) return day?.nextAfter(null);
    final now = day.stopOf(shown.number);
    final isStillHis = now != null && now.state == StopState.toVisit && !now.isAsked;
    return isStillHis ? now : day.nextAfter(shown);
  }

  /// سُجلت نتيجة، فالتالي بعدها
  void after(WorkStop stop, List<WorkStop> withIt) =>
      state = ref.read(workDayProvider)?.nextAfter(stop, done: withIt);
}

final currentStopProvider = NotifierProvider<CurrentStop, WorkStop?>(
  CurrentStop.new,
  dependencies: [workDayProvider],
);
