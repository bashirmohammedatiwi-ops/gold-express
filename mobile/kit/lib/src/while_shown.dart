import 'dart:async';

import 'package:flutter/widgets.dart';

/// شاشة تنتظر ما يفعله غيره وهو واقف أمامها. القسم المخفي يبقى حياً، ولا يسأل السيرفر
mixin WhileShown<W extends StatefulWidget> on State<W> {
  Duration get every;
  void onEach();

  Timer? _timer;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!TickerMode.valuesOf(context).enabled) {
      _timer?.cancel();
      _timer = null;
    } else {
      _timer ??= Timer.periodic(every, (_) => onEach());
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}
