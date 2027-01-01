import 'dart:async';

import 'package:flutter/widgets.dart';

/// نموذج طويل: إذا نقص شيء فوق الشاشة أو تحتها ننزل إليه، فلا يبحث عنه من ضغط الحفظ
mixin FormSpots<W extends StatefulWidget> on State<W> {
  final _spots = <String, GlobalKey>{};

  Widget spot(String field, Widget child) =>
      KeyedSubtree(key: _spots.putIfAbsent(field, GlobalKey.new), child: child);

  bool hasSpot(String field) => _spots[field]?.currentContext != null;

  /// بعد الرسم، فقد تكون الخانة في قسم فُتح الآن بسبب خطئها
  void showSpot(String field) => WidgetsBinding.instance.addPostFrameCallback((_) {
    final place = _spots[field]?.currentContext;
    if (!mounted || place == null) return;
    unawaited(
      Scrollable.ensureVisible(
        place,
        alignment: 0.15,
        duration: const Duration(milliseconds: 250),
        curve: Curves.easeOut,
      ),
    );
  });
}
