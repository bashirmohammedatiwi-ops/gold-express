import 'dart:math';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'theme.dart';

enum FieldKind { text, phone, password, code, amount, count, serial, link }

/// حقل باسمه فوقه وخطئه تحته. الأرقام تُقبل بلوحة عربية وتُكتب من اليسار
class AppField extends StatelessWidget {
  const AppField(
    this.label, {
    super.key,
    required this.controller,
    this.kind = FieldKind.text,
    this.error,
    this.hint,
    this.isNew = false,
    this.autofocus = false,
    this.lines = 1,
    this.digits = 6,
    this.isMain = false,
    this.isOnHero = false,
    this.onChanged,
    this.onSubmitted,
    this.action,
  });

  final String label;
  final TextEditingController controller;
  final FieldKind kind;
  final String? error;
  final String? hint;

  /// كلمة سر تُختار الآن، فيقترح الهاتف حفظها
  final bool isNew;
  final bool autofocus;

  /// أكثر من سطر لنص طويل يُلصق أو يُكتب
  final int lines;

  /// طول الرمز، أو أكثر ما يُكتب من رقم مطبوع
  final int digits;

  /// ما فُتحت الشاشة لأجله، برقم كبير
  final bool isMain;
  final bool isOnHero;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onSubmitted;

  /// زر في طرف الحقل، كلصق الرقم
  final Widget? action;

  /// الرقم لا ينكسر إلى سطر ثانٍ، فلو كبر بلا حد لقُصّ أوله ولم يُراجع قبل الحفظ
  double get _mostScale => switch (kind) {
    FieldKind.phone || FieldKind.amount => isMain ? 1.1 : 1.6,
    _ => double.infinity,
  };

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    OutlineInputBorder edge(Color color, [double width = 1]) => OutlineInputBorder(
      borderRadius: Shape.control,
      borderSide: BorderSide(color: color, width: width),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        ExcludeSemantics(
          child: Text(
            label,
            style: Texts.body.copyWith(
              color: isOnHero ? Palette.onHero : null,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        Semantics(
          label: label,
          child: MediaQuery.withClampedTextScaling(
            maxScaleFactor: _mostScale,
            child: TextField(
              controller: controller,
              autofocus: autofocus,
              maxLines: lines,
              onChanged: onChanged,
              onSubmitted: onSubmitted == null ? null : (_) => onSubmitted!(),
              obscureText: kind == FieldKind.password,
              keyboardType: switch (kind) {
                FieldKind.text => lines > 1 ? TextInputType.multiline : TextInputType.text,
                FieldKind.password => TextInputType.visiblePassword,
                FieldKind.phone => TextInputType.phone,
                // لوحة الروابط بلا سطر جديد
                FieldKind.link => lines > 1 ? TextInputType.multiline : TextInputType.url,
                FieldKind.code ||
                FieldKind.amount ||
                FieldKind.count ||
                FieldKind.serial => TextInputType.number,
              },
              autofillHints: switch (kind) {
                FieldKind.phone => const [AutofillHints.telephoneNumber, AutofillHints.username],
                FieldKind.password => [isNew ? AutofillHints.newPassword : AutofillHints.password],
                FieldKind.code => const [AutofillHints.oneTimeCode],
                _ => null,
              },
              inputFormatters: switch (kind) {
                FieldKind.phone => const [DigitsOnly(11)],
                FieldKind.code || FieldKind.serial => [DigitsOnly(digits)],
                FieldKind.amount => const [DigitsOnly(9, isGrouped: true)],
                FieldKind.count => const [DigitsOnly(3)],
                _ => null,
              },
              textDirection: kind == FieldKind.text ? null : TextDirection.ltr,
              textAlign: kind == FieldKind.code
                  ? TextAlign.center
                  : kind == FieldKind.text
                  ? TextAlign.start
                  : TextAlign.right,
              style: kind == FieldKind.code
                  ? Texts.strong.copyWith(letterSpacing: 6)
                  : isMain
                  ? Texts.figure.copyWith(fontSize: kind == FieldKind.amount ? 38 : 27)
                  : Texts.body.copyWith(fontSize: 17),
              decoration: InputDecoration(
                filled: true,
                fillColor: palette.panel,
                hoverColor: Colors.transparent,
                // العملة في طرف الحقل البعيد عن الرقم
                suffixIcon: isMain && kind == FieldKind.amount
                    ? Center(
                        widthFactor: 1.8,
                        child: Text('د.ع', style: Texts.body.copyWith(color: palette.muted)),
                      )
                    : action,
                contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: isMain ? 12 : 15),
                enabledBorder: edge(error == null ? palette.controlLine : palette.bad),
                focusedBorder: edge(isOnHero ? Palette.gold : palette.link, 2),
              ),
            ),
          ),
        ),
        if (error ?? hint case final note?)
          Text(
            note,
            style: Texts.small.copyWith(
              color: isOnHero
                  ? Palette.onHero
                  : error == null
                  ? palette.muted
                  : palette.bad,
              fontWeight: error != null ? FontWeight.w700 : FontWeight.w600,
            ),
          ),
      ],
    );
  }
}

/// أرقام إنكليزية فقط، بفواصل للمبالغ
class DigitsOnly extends TextInputFormatter {
  const DigitsOnly(this.most, {this.isGrouped = false});
  final int most;
  final bool isGrouped;

  @override
  TextEditingValue formatEditUpdate(TextEditingValue before, TextEditingValue after) {
    final digits = digitsOf(after.text);
    final kept = digits.length > most ? digits.substring(0, most) : digits;
    final text = isGrouped && kept.isNotEmpty ? formatNumber(int.parse(kept)) : kept;
    // المؤشر يبقى بعد الرقم نفسه ولو زادت الفواصل قبله
    final typed = digitsOf(after.text.substring(0, max(after.selection.end, 0))).length;
    var at = 0;
    for (var seen = 0; at < text.length && seen < typed; at++) {
      if (text[at] != ',') seen++;
    }
    return TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: at),
    );
  }
}
