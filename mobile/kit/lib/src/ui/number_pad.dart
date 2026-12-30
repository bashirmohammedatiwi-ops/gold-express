import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'field.dart';
import 'ground.dart';
import 'screen.dart';
import 'theme.dart';

/// لوحة أرقام كبيرة لإبهام واحدة وهو واقف. ترتيبها كلوحة الهاتف في اللغتين
class NumberPad extends StatelessWidget {
  const NumberPad({super.key, required this.onDigits, required this.onErase, this.roomy = false});
  final bool roomy;

  /// رقم واحد، أو ثلاثة أصفار
  final ValueChanged<String> onDigits;
  final VoidCallback onErase;

  double _height(BuildContext context) {
    if (isShortPhone(context)) return 50;
    if (!roomy) return 56;
    final usable = MediaQuery.sizeOf(context).height - MediaQuery.viewPaddingOf(context).vertical;
    return 56 + ((usable - 740) / 5).clamp(0.0, 22.0);
  }

  static const _rows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['000', '0', null],
  ];

  @override
  Widget build(BuildContext context) => Directionality(
    textDirection: TextDirection.ltr,
    child: Column(
      spacing: 8,
      children: [
        for (final row in _rows)
          Row(
            spacing: 8,
            children: [
              for (final digits in row)
                Expanded(
                  child: digits == null
                      ? _Key(
                          height: _height(context),
                          label: 'امسح رقماً',
                          onTap: onErase,
                          child: const Icon(LucideIcons.delete, size: 24),
                        )
                      : _Key(
                          height: _height(context),
                          onTap: () => onDigits(digits),
                          child: Text(digits, style: Texts.figure.copyWith(fontSize: 24)),
                        ),
                ),
            ],
          ),
      ],
    ),
  );
}

class _Key extends StatelessWidget {
  final double height;
  const _Key({required this.height, this.label, required this.onTap, required this.child});
  final String? label;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final isBlue = Ground.of(context).isBlue;
    final color = isBlue ? Palette.onHero : context.palette.link;
    return MergeSemantics(
      child: Semantics(
        button: true,
        label: label,
        child: Material(
          color: isBlue ? Ground.veil : context.palette.tint,
          borderRadius: Shape.control,
          clipBehavior: Clip.antiAlias,
          textStyle: TextStyle(color: color),
          child: IconTheme.merge(
            data: IconThemeData(color: color),
            child: InkWell(
              onTap: onTap,
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: height),
                child: Center(child: child),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// لوحة تكتب في رقم على الشاشة بلا لوحة الهاتف. ومن يعمل على حاسبة يكتب بأزرارها
class TypingPad extends StatelessWidget {
  final bool roomy;
  const TypingPad(
    this.field, {
    super.key,
    this.roomy = false,
    this.onPaste,
    required this.format,
    required this.onChanged,
  });
  final TextEditingController field;
  final DigitsOnly format;
  final VoidCallback onChanged;

  /// لبعض الحقول، مثل الهاتف، قواعد للصق تختلف عن الكتابة رقماً رقماً.
  final VoidCallback? onPaste;

  void _type(String text) => _write(field, format, text, onChanged);
  void _add(String digits) => _type(field.text + digits);
  void _erase() {
    final digits = digitsOf(field.text);
    if (digits.isNotEmpty) _type(digits.substring(0, digits.length - 1));
  }

  KeyEventResult _onKey(FocusNode _, KeyEvent event) {
    if (event is KeyUpEvent) return KeyEventResult.ignored;
    final keyboard = HardwareKeyboard.instance;
    final isPaste =
        event.logicalKey == LogicalKeyboardKey.keyV &&
        (keyboard.isControlPressed || keyboard.isMetaPressed);
    final digits = digitsOf(event.character ?? '');
    if (event.logicalKey == LogicalKeyboardKey.backspace) {
      _erase();
    } else if (isPaste) {
      if (onPaste case final paste?) {
        paste();
      } else {
        _paste(field, format, onChanged);
      }
    } else if (digits.isNotEmpty) {
      _add(digits);
    } else {
      return KeyEventResult.ignored;
    }
    return KeyEventResult.handled;
  }

  @override
  Widget build(BuildContext context) => Focus(
    autofocus: true,
    onKeyEvent: _onKey,
    child: NumberPad(onDigits: _add, onErase: _erase, roomy: roomy),
  );
}

/// ضغطة مطوّلة على الرقم تلصق مكانه رقماً نُسخ من مكان آخر
class HoldToPaste extends StatelessWidget {
  const HoldToPaste(
    this.field, {
    super.key,
    required this.format,
    required this.onChanged,
    required this.child,
  });
  final TextEditingController field;
  final DigitsOnly format;
  final VoidCallback onChanged;
  final Widget child;

  @override
  Widget build(BuildContext context) => GestureDetector(
    behavior: HitTestBehavior.opaque,
    onLongPress: () => _paste(field, format, onChanged),
    child: child,
  );
}

Future<void> _paste(TextEditingController field, DigitsOnly format, VoidCallback onChanged) async {
  final copied = await Clipboard.getData(Clipboard.kTextPlain);
  if (digitsOf(copied?.text ?? '').isNotEmpty) _write(field, format, copied!.text!, onChanged);
}

void _write(TextEditingController field, DigitsOnly format, String text, VoidCallback onChanged) {
  field.value = format.formatEditUpdate(
    field.value,
    TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    ),
  );
  onChanged();
}
