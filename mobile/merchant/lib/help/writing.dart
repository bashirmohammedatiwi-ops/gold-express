import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'help_data.dart';
import 'open_sent.dart';

/// سؤال عن مال: سطر في الحساب، أو كشف كامل. يكتبه حيث يراه.
/// about ما نقوله نحن عنه، وopenFile لمن له أن يرى ملف الشحنة
Future<void> askAboutMoney(
  BuildContext context,
  OwnProblem problem, {
  required String title,
  String? about,
  String? number,
  int? payoutId,
  VoidCallback? openFile,
}) async {
  final sent = await showSheet<OwnProblemSent>(
    context,
    title: title,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        if (about != null) Text(about),
        _Question(problem, number: number, payoutId: payoutId),
        if (openFile != null)
          Builder(
            builder: (sheet) => AppButton(
              'افتح الشحنة',
              kind: ButtonKind.plain,
              onPressed: () {
                Navigator.pop(sheet);
                openFile();
              },
            ),
          ),
      ],
    ),
  );
  if (context.mounted && sent != null) openSent(context, sent, replaces: false);
}

class _Question extends ConsumerStatefulWidget {
  const _Question(this.problem, {this.number, this.payoutId});
  final OwnProblem problem;
  final String? number;
  final int? payoutId;

  @override
  ConsumerState<_Question> createState() => _QuestionState();
}

class _QuestionState extends ConsumerState<_Question> with Submitting, Reporting {
  Future<bool> _send(String text) async {
    final sent = await report(
      widget.problem,
      number: widget.number,
      payoutId: widget.payoutId,
      text: text,
    );
    if (mounted && sent != null) Navigator.pop(context, sent);
    return sent != null;
  }

  @override
  Widget build(BuildContext context) => Writing(
    label: widget.number == null ? 'ما سؤالك؟' : 'كم الصحيح، ولماذا؟',
    action: 'أرسل',
    isBusy: isBusy,
    error: errorOf('text') ?? failure?.message,
    onSend: _send,
  );
}

/// نص يكتبه ثم يرسله. لا يُرسل فارغاً
class Writing extends StatefulWidget {
  const Writing({
    super.key,
    required this.label,
    required this.action,
    required this.onSend,
    this.isBusy = false,
    this.error,
  });
  final String label;
  final String action;
  final Future<bool> Function(String text) onSend;
  final bool isBusy;
  final String? error;

  @override
  State<Writing> createState() => _WritingState();
}

class _WritingState extends State<Writing> {
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final isSent = await widget.onSend(_text.text.trim());
    if (mounted && isSent) _text.clear();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      AppField(
        widget.label,
        controller: _text,
        lines: 3,
        error: widget.error,
        onChanged: (_) => setState(() {}),
      ),
      AppButton(
        widget.action,
        isBusy: widget.isBusy,
        onPressed: _text.text.trim().isEmpty ? null : _send,
      ),
    ],
  );
}
