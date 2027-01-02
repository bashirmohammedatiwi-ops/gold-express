import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

/// الرموز مطفأة، والجهاز جديد: ينتظر «نعم، أنا» من جهاز دخل منه سابقاً، ثم يدخل وحده
class ApprovalStep extends StatefulWidget {
  const ApprovalStep({super.key, required this.onAsk, required this.onLost, required this.onBack});

  /// الدخول نفسه مرة أخرى. إذا وافق ذهبت هذه الشاشة
  final Future<void> Function() onAsk;
  final VoidCallback onLost;
  final VoidCallback onBack;

  @override
  State<ApprovalStep> createState() => _ApprovalStepState();
}

class _ApprovalStepState extends State<ApprovalStep> with WhileShown {
  bool _isAsking = false;
  ApiFailure? _failure;

  @override
  Duration get every => const Duration(seconds: 4);

  /// جوابه الأخير: قال «لا، امنعه»، أو تبدلت كلمته. بلا إنترنت نسأل بعد قليل
  bool get _isOver => _failure != null && _failure != ApiFailure.offline;

  @override
  Future<void> onEach() async {
    if (_isAsking || _isOver) return;
    _isAsking = true;
    try {
      await widget.onAsk();
      if (!mounted) return unawaited(HapticFeedback.vibrate());
      setState(() => _failure = null);
    } on ApiFailure catch (failure) {
      if (mounted) setState(() => _failure = failure);
    } finally {
      _isAsking = false;
    }
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'وافق من جهازك الأول',
    subtitle: 'هذا الجهاز جديد على حسابك',
    isBlue: true,
    onBack: widget.onBack,
    footer: [AppButton('ضاع جهازي الأول', kind: ButtonKind.plain, onPressed: widget.onLost)],
    children: [
      AppCard.rows(const [
        LineRow(
          mark: DiamondIcon(LucideIcons.smartphone),
          title: 'افتح حسابك على الجهاز الذي تستعمله',
          note: 'هذا التطبيق في هاتفك الأول، أو بوابة التاجر على حاسوبك',
        ),
        LineRow(
          mark: DiamondIcon(LucideIcons.check, tone: Tone.good),
          title: 'اضغط «نعم، أنا» في الرئيسية',
          note: 'ثم تدخل من هنا وحدك',
        ),
      ]),
      switch (_failure) {
        null => const Notice('ننتظر موافقتك. لا تغلق هذه الشاشة.', tone: Tone.warn),
        ApiFailure.offline => const Notice('بلا إنترنت. نتأكد عندما يعود.', tone: Tone.warn),
        final failure => Notice(failure.message, tone: Tone.bad),
      },
    ],
  );
}
