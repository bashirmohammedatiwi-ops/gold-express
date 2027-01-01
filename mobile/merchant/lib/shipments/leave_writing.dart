import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// على الشاشة ما يضيع إذا تركها. true: اختار تركه. وإغلاق السؤال بقاء
Future<bool> leavesWriting(
  BuildContext context, {
  required String title,
  required String text,
  required String stay,
  required String leave,
}) async =>
    await showSheet<bool>(
      context,
      title: title,
      child: Builder(
        builder: (sheet) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            Text(text),
            AppButton(stay, onPressed: () => Navigator.pop(sheet, false)),
            AppButton(leave, kind: ButtonKind.plain, onPressed: () => Navigator.pop(sheet, true)),
          ],
        ),
      ),
    ) ??
    false;
