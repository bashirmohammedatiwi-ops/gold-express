import 'dart:async';

import 'package:clock/clock.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../ui/button.dart';
import '../ui/feedback.dart';
import '../ui/field.dart';
import '../ui/screen.dart';
import '../ui/sheet.dart';
import '../ui/theme.dart';
import 'camera.dart';
import 'choose_parcel.dart';

/// الكاميرا تقرأ الملصقات واحداً بعد آخر، والجواب تحتها
class LabelReader extends ConsumerStatefulWidget {
  const LabelReader({
    super.key,
    required this.hint,
    required this.onRead,
    this.mayWrite = false,
    this.onWritten,
    this.onAccepted,
  });
  final String hint;

  /// ما يُفعل بالتي قُبلت الآن، في سطر جوابها
  final Widget? onAccepted;

  /// رقم مكتوب لا يثبت أنها أمامه. يُقبل حيث يزيد عهدته، لا حيث ينقصها
  final bool mayWrite;

  /// يقول لمن هي الشحنة التي كُتب رقمها، ويُسأل من كتبه هل هي أمامه قبل onRead.
  /// غائب حيث لا يضر رقم خطأ
  final Future<String> Function(String code)? onWritten;

  /// يعيد ما يُقال عن الشحنة. وما رفضه السيرفر يظهر سببه
  final Future<String> Function(String code) onRead;

  @override
  ConsumerState<LabelReader> createState() => _LabelReaderState();
}

class _LabelReaderState extends ConsumerState<LabelReader> {
  /// الكاميرا تقرأ الملصق نفسه مرات وهو أمامها. يُنسى بعد أن يغيب عنها هذه المدة
  static const _sameLabel = Duration(seconds: 3);

  ({String code, DateTime at})? _last;
  bool _isBusy = false;
  bool _isStopped = false;
  ({String text, Tone tone})? _answer;

  Future<void> _seen(String code) async {
    final last = _last;
    final isStillThere = last?.code == code && clock.now().difference(last!.at) < _sameLabel;
    if (!isStillThere) await _read(code);
    _last = (code: code, at: clock.now());
  }

  Future<void> _read(String code, {bool isWritten = false}) async {
    if (_isBusy) return;
    _isBusy = true;
    String? chosen;
    try {
      if (isWritten && !await _isHere(code)) return;
      _tell(await widget.onRead(code), Tone.good);
      unawaited(HapticFeedback.mediumImpact());
    } on ApiFailure catch (problem) {
      final tone = _toneOf(problem);
      _tell(problem.message, tone);
      if (tone == Tone.bad) unawaited(HapticFeedback.vibrate());
      if (problem.choices.isNotEmpty && mounted) {
        chosen = await chooseParcel(context, problem.choices);
      }
    } finally {
      _isBusy = false;
    }
    if (chosen != null) await _read(chosen, isWritten: isWritten);
  }

  Future<bool> _isHere(String code) async {
    final whose = await widget.onWritten?.call(code);
    if (whose == null) return true;
    return mounted && await confirmParcel(context, whose);
  }

  /// من أعاد ملصقاً أو انتظر مديره لم يخطئ، فلا أحمر ولا اهتزاز
  static Tone _toneOf(ApiFailure problem) => switch (problem.code) {
    'already_scanned' => Tone.neutral,
    'waits_for_manager' => Tone.warn,
    _ => Tone.bad,
  };

  void _tell(String text, Tone tone) {
    if (mounted) setState(() => _answer = (text: text, tone: tone));
  }

  Future<void> _write() async {
    final code = await showSheet<String>(
      context,
      title: 'الرقم المكتوب على الملصق',
      child: const _WrittenCode(),
    );
    if (code != null && code.isNotEmpty) await _read(code, isWritten: true);
  }

  bool _cameraTurned(CameraStopped camera) {
    setState(() => _isStopped = camera.isStopped);
    return true;
  }

  /// ثلث الشاشة، وأقل منه في الهاتف القصير، ليبقى ما فوقها وجوابها تحتها ظاهرين
  static double _heightIn(BuildContext context) =>
      isShortPhone(context) ? 190 : (MediaQuery.sizeOf(context).height * 0.36).clamp(210, 320);

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      ClipRRect(
        borderRadius: Shape.card,
        child: ConstrainedBox(
          // متوقفة: نصها وزرها يأخذان ما يحتاجان، ولا يُقصان
          constraints: _isStopped
              ? BoxConstraints(minHeight: _heightIn(context))
              : BoxConstraints.tightFor(height: _heightIn(context)),
          child: Stack(
            fit: StackFit.passthrough,
            children: [
              NotificationListener<CameraStopped>(
                onNotification: _cameraTurned,
                child: ref.watch(cameraProvider)(_seen),
              ),
              if (widget.mayWrite && !_isStopped)
                PositionedDirectional(bottom: 10, end: 10, child: _WriteCorner(_write)),
            ],
          ),
        ),
      ),
      if (_answer != null || !_isStopped)
        Semantics(
          liveRegion: true,
          child: Notice(
            _answer?.text ?? widget.hint,
            tone: _answer?.tone ?? Tone.neutral,
            action: _answer?.tone == Tone.good ? widget.onAccepted : null,
          ),
        ),
      if (widget.mayWrite && _isStopped)
        AppButton(
          ref.read(sayProvider)('اكتب رقم الشحنة'),
          icon: LucideIcons.keyboard,
          onPressed: _write,
        ),
    ],
  );
}

/// على زاوية الكاميرا: ملصق ممزق لا يُقرأ يُكتب رقمه، ولا يأخذ ذلك سطراً ممن يمسح
class _WriteCorner extends StatelessWidget {
  const _WriteCorner(this.onPressed);
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => IconButton.filled(
    tooltip: 'الملصق لا يُقرأ؟ اكتب رقمه',
    style: IconButton.styleFrom(
      backgroundColor: Palette.onGold.withValues(alpha: 0.72),
      foregroundColor: Palette.onHero,
      minimumSize: const Size.square(48),
    ),
    icon: const Icon(LucideIcons.keyboard, size: 24),
    onPressed: onPressed,
  );
}

class _WrittenCode extends ConsumerStatefulWidget {
  const _WrittenCode();

  @override
  ConsumerState<_WrittenCode> createState() => _WrittenCodeState();
}

class _WrittenCodeState extends ConsumerState<_WrittenCode> {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _done() => Navigator.pop(context, _code.text.trim());

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      AppField(
        ref.read(sayProvider)('رقم الشحنة'),
        controller: _code,
        autofocus: true,
        onSubmitted: _done,
      ),
      AppButton('تم', onPressed: _done),
    ],
  );
}
