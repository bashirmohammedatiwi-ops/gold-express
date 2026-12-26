import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// قراءة يغيّرها غيرك وأنت تنظر إليها: تتجدد وحدها ما دامت معروضة، ومع كل رجوع إلى التطبيق
extension Live on Ref {
  void refreshWhileShown({Duration every = const Duration(minutes: 1)}) {
    final timer = Timer(every, invalidateSelf);
    final life = AppLifecycleListener(
      onResume: invalidateSelf,
      // لا يسأل السيرفر وهو في الخلفية
      onHide: timer.cancel,
    );
    onDispose(() {
      timer.cancel();
      life.dispose();
    });
  }
}
