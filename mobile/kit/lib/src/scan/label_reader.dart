import 'dart:async';

import 'package:clock/clock.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../contracts.g.dart';
import '../ui/button.dart';
import '../ui/card.dart';
import '../ui/feedback.dart';
import '../ui/field.dart';
import '../ui/sheet.dart';
import '../ui/theme.dart';
import 'camera.dart';

/// الكاميرا تقرأ الملصقات واحداً بعد آخر، والجواب تحتها
class LabelReader extends ConsumerStatefulWidget {
  const LabelReader({super.key, required this.hint, required this.onRead, this.mayWrite = false});
  final String hint;

  /// رقم مكتوب لا يثبت أنها أمامه. يُقبل حيث يزيد عهدته، لا حيث ينقصها
  final bool mayWrite;

  /// يعيد ما يُقال عن الشحنة. وما رفضه السيرفر يظهر سببه
  final Future<String> Function(String code) onRead;

  @override
  ConsumerState<LabelReader> createState() => _LabelReaderState();
}

class _LabelReaderState extends ConsumerState<LabelReader> {
  /// الكاميرا تقرأ الملصق نفسه مرات وهو أمامها
  static const _sameLabel = Duration(seconds: 3);

  ({String code, DateTime at})? _last;
  bool _isBusy = false;
  ({String text, Tone tone})? _answer;

  Future<void> _seen(String code) async {
    final last = _last;
    if (last?.code == code && clock.now().difference(last!.at) < _sameLabel) return;
    await _read(code);
    _last = (code: code, at: clock.now());
  }

  Future<void> _read(String code) async {
    if (_isBusy) return;
    _isBusy = true;
    String? chosen;
    try {
      _tell(await widget.onRead(code), Tone.good);
      unawaited(HapticFeedback.mediumImpact());
    } on ApiFailure catch (problem) {
      _tell(problem.message, Tone.bad);
      unawaited(HapticFeedback.vibrate());
      chosen = await _choose(problem);
    } finally {
      _isBusy = false;
    }
    if (chosen != null) await _read(chosen);
  }

  /// رقم على أكثر من شحنة: من أمامه الملصق يعرف أيها في يده
  Future<String?> _choose(ApiFailure problem) async => problem.choices.isEmpty || !mounted
      ? null
      : showSheet<String>(
          context,
          title: 'أيها أمامك؟',
          child: Column(
            children: [
              for (final ParcelChoice(:code, :number, :recipientName, :merchantName, :branchName)
                  in problem.choices)
                LineRow(
                  title: branchName == null ? recipientName ?? number : 'شحنة $branchName',
                  note: [
                    if (branchName == null && merchantName != null) 'من $merchantName',
                    number,
                  ].join('، '),
                  onTap: () => Navigator.pop(context, code),
                ),
            ],
          ),
        );

  void _tell(String text, Tone tone) {
    if (mounted) setState(() => _answer = (text: text, tone: tone));
  }

  Future<void> _write() async {
    final code = await showSheet<String>(
      context,
      title: 'الرقم المكتوب على الملصق',
      child: const _WrittenCode(),
    );
    if (code != null && code.isNotEmpty) await _read(code);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      ClipRRect(
        borderRadius: Corners.card,
        child: SizedBox(height: 300, child: ref.watch(cameraProvider)(_seen)),
      ),
      Semantics(
        liveRegion: true,
        child: Notice(_answer?.text ?? widget.hint, tone: _answer?.tone ?? Tone.neutral),
      ),
      if (widget.mayWrite)
        AppButton('الملصق لا يُقرأ؟ اكتب رقمه', kind: ButtonKind.quiet, onPressed: _write),
    ],
  );
}

class _WrittenCode extends StatefulWidget {
  const _WrittenCode();

  @override
  State<_WrittenCode> createState() => _WrittenCodeState();
}

class _WrittenCodeState extends State<_WrittenCode> {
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
      AppField('رقم الشحنة', controller: _code, autofocus: true, onSubmitted: _done),
      AppButton('تم', onPressed: _done),
    ],
  );
}
