import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../day/while_shown.dart';
import 'count.dart';

/// شاشة عن كشف ينتظر جواب غيره: يؤكد التاجر، أو يوافق المدير، وهو واقف أمامهم
mixin FollowsCount<W extends ConsumerStatefulWidget> on ConsumerState<W>, WhileShown<W> {
  int get countId;

  CountOf get count => ref.read(countProvider(countId).notifier);

  @override
  Duration get every => const Duration(seconds: 5);

  @override
  void onEach() {
    final isWaiting = switch (ref.read(countProvider(countId)).value) {
      Handover(endedAt: null, :final kind, :final status, :final aside) =>
        kind == HandoverKind.returnValue ||
            status == HandoverStatus.confirming ||
            aside.any((one) => one.isAsked),
      _ => false,
    };
    // انقطع الإنترنت: يُسأل في الدورة القادمة
    if (isWaiting) count.refresh().onError<ApiFailure>((_, _) {});
  }
}
