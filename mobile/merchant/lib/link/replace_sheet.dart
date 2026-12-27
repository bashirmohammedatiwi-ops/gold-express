import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// هل عرفه غيره. الجواب يقرر متى ينتهي القديم. null إذا تراجع
Future<bool?> askIfExposed(BuildContext context, {required String what}) => showSheet<bool>(
  context,
  title: 'لماذا تبدّل $what؟',
  child: Builder(
    builder: (context) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows([
          LineRow(
            title: 'عرفه غيري',
            note: 'ينتهي القديم الآن. يتوقف نظامك حتى تضع الجديد فيه',
            mark: const DiamondIcon(LucideIcons.shieldAlert, tone: Tone.bad),
            onTap: () => Navigator.pop(context, true),
          ),
          LineRow(
            title: 'تبديل عادي',
            note: 'يعمل القديم معه 24 ساعة، فلا يتوقف نظامك',
            mark: const DiamondIcon(LucideIcons.refreshCw),
            onTap: () => Navigator.pop(context, false),
          ),
        ]),
        AppButton('إلغاء', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
      ],
    ),
  ),
);
