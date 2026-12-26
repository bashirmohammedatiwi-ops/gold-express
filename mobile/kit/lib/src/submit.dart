import 'package:flutter/widgets.dart';

import 'api.dart';
import 'ui/feedback.dart';

/// شاشة تحفظ شيئاً: لا يُضغط زرها مرتين، وخطأ السيرفر يظهر فيها
mixin Submitting<W extends StatefulWidget> on State<W> {
  bool isBusy = false;
  ApiFailure? failure;

  /// الخطأ العام. أخطاء الحقول تظهر تحت حقولها
  Widget? get failureNotice => switch (failure) {
    ApiFailure(:final message, :final fields) when fields.isEmpty => Notice(
      message,
      tone: Tone.bad,
    ),
    _ => null,
  };

  String? errorOf(String field) => failure?.fields[field];

  /// يرجع true إذا نجح
  Future<bool> submit(Future<void> Function() run) async {
    if (isBusy) return false;
    setState(() {
      isBusy = true;
      failure = null;
    });
    try {
      await run();
      return true;
    } on ApiFailure catch (problem) {
      if (mounted) setState(() => failure = problem);
      return false;
    } finally {
      if (mounted) setState(() => isBusy = false);
    }
  }
}
