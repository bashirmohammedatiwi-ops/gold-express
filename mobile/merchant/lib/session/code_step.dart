import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// رمز من رسالة أو من تطبيق المصادقة، قبل أن يدخل
class CodeStep extends StatefulWidget {
  const CodeStep({
    super.key,
    required this.title,
    required this.subtitle,
    required this.text,
    required this.action,
    required this.onSend,
    required this.onBack,
    this.below,
    this.other,
  });
  final String title;
  final String subtitle;
  final String text;
  final String action;
  final Future<void> Function(String code) onSend;
  final VoidCallback onBack;

  final Widget? below;

  /// لمن ليس عنده الرمز
  final ({String label, Future<void> Function() run})? other;

  @override
  State<CodeStep> createState() => _CodeStepState();
}

class _CodeStepState extends State<CodeStep> with Submitting {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _send() => submit(() => widget.onSend(_code.text));

  Future<void> _other() async {
    _code.clear();
    await submit(widget.other!.run);
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: widget.title,
    subtitle: widget.subtitle,
    below: widget.below,
    isBlue: true,
    onBack: widget.onBack,
    footer: [
      AppButton(widget.action, kind: ButtonKind.gold, isBusy: isBusy, onPressed: _send),
      if (widget.other case final other?)
        AppButton(other.label, kind: ButtonKind.plain, onPressed: isBusy ? null : _other),
    ],
    children: [
      AppCard(
        children: [
          CodeField('الرمز', controller: _code, onFull: _send, error: errorOf('code')),
          ?failureNotice,
        ],
      ),
      Text(
        widget.text,
        textAlign: TextAlign.center,
        style: Texts.body.copyWith(color: Palette.onHeroMuted),
      ),
    ],
  );
}
