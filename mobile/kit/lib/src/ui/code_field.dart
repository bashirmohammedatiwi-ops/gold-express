import 'package:material_ui/material_ui.dart';

import 'field.dart';
import 'theme.dart';

/// رمز من ستة أرقام، كل رقم في مربع. تحته حقل واحد حقيقي: يُلصق فيه، ويملؤه الهاتف من الرسالة،
/// ويقرؤه قارئ الشاشة. ويُرسل وحده عند الرقم الأخير
class CodeField extends StatefulWidget {
  const CodeField(
    this.label, {
    super.key,
    required this.controller,
    required this.onFull,
    this.error,
  });
  static const digits = 6;

  final String label;
  final TextEditingController controller;
  final VoidCallback onFull;
  final String? error;

  @override
  State<CodeField> createState() => _CodeFieldState();
}

class _CodeFieldState extends State<CodeField> {
  final _focus = FocusNode();

  @override
  void didUpdateWidget(CodeField old) {
    super.didUpdateWidget(old);
    // الرمز الخطأ لا يُصحح، يُكتب غيره
    if (widget.error != null && old.error == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        widget.controller.clear();
        if (mounted) _focus.requestFocus();
      });
    }
  }

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      Stack(
        children: [
          ExcludeSemantics(
            child: ListenableBuilder(
              listenable: Listenable.merge([widget.controller, _focus]),
              builder: (context, _) => Directionality(
                textDirection: TextDirection.ltr,
                child: Row(
                  spacing: 8,
                  children: [
                    for (var at = 0; at < CodeField.digits; at++)
                      Expanded(
                        child: _Box(
                          widget.controller.text.characters.elementAtOrNull(at),
                          isNext: _focus.hasFocus && at == widget.controller.text.length,
                          isWrong: widget.error != null && widget.controller.text.isEmpty,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
          Positioned.fill(
            child: Semantics(label: widget.label, child: _hidden()),
          ),
        ],
      ),
      if (widget.error case final error?)
        Semantics(
          liveRegion: true,
          child: Text(error, style: Texts.body.copyWith(color: context.palette.bad)),
        ),
    ],
  );

  /// فوق المربعات وبلا لون، فاللمس والقائمة الطويلة ولوحة المفاتيح كلها له
  Widget _hidden() => TextField(
    controller: widget.controller,
    focusNode: _focus,
    autofocus: true,
    expands: true,
    maxLines: null,
    showCursor: false,
    keyboardType: TextInputType.number,
    autofillHints: const [AutofillHints.oneTimeCode],
    inputFormatters: const [DigitsOnly(CodeField.digits)],
    textDirection: TextDirection.ltr,
    style: const TextStyle(color: Colors.transparent),
    decoration: const InputDecoration(border: InputBorder.none),
    onChanged: (code) {
      if (code.length == CodeField.digits) widget.onFull();
    },
  );
}

class _Box extends StatelessWidget {
  const _Box(this.digit, {required this.isNext, required this.isWrong});
  final String? digit;
  final bool isNext;
  final bool isWrong;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Container(
      height: 60,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: palette.wash,
        borderRadius: context.shape.control,
        border: Border.all(
          color: isNext
              ? Palette.gold
              : isWrong
              ? palette.bad
              : palette.controlLine,
          width: isNext ? 2.5 : 1.2,
        ),
      ),
      child: FittedBox(child: Text(digit ?? '', style: Texts.figure.copyWith(fontSize: 26))),
    );
  }
}
