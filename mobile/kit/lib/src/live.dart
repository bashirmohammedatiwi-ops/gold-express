import 'dart:async';

import 'package:clock/clock.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// قراءة يغيّرها غيرك وأنت تنظر إليها: تتجدد وحدها ما دامت معروضة، ومع كل رجوع إلى التطبيق
extension Live on Ref {
  void refreshWhileShown({Duration every = const Duration(minutes: 1)}) {
    final age = clock.stopwatch()..start();
    var listening = true;
    var needsRefresh = false;
    Timer? timer;

    void cancel() {
      timer?.cancel();
      timer = null;
    }

    void schedule() {
      cancel();
      if (!listening || !mounted) return;
      // قد يُنشأ المصدر بعدما أُخفي التطبيق، فلا تصله إشارة الإخفاء السابقة.
      switch (WidgetsBinding.instance.lifecycleState) {
        case AppLifecycleState.hidden || AppLifecycleState.paused || AppLifecycleState.detached:
          return;
        default:
          break;
      }
      // عودة سريعة إلى تبويب لا تؤخر موعده. إن فات الموعد ننتظر نهاية بناء التبويب
      // ليجتمع رجوع التطبيق ورجوع المستمع في تحديث واحد يمكن إلغاؤه.
      final left = every - age.elapsed;
      timer = Timer(needsRefresh || left.isNegative ? Duration.zero : left, () {
        if (listening && mounted) invalidateSelf();
      });
    }

    final life = AppLifecycleListener(
      onResume: () {
        needsRefresh = true;
        schedule();
      },
      onHide: cancel,
      onPause: cancel,
      onDetach: cancel,
    );
    onCancel(() {
      listening = false;
      cancel();
    });
    onResume(() {
      listening = true;
      schedule();
    });
    onDispose(() {
      cancel();
      age.stop();
      life.dispose();
    });
    schedule();
  }
}
