import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// اسم معلومة وقيمتها على سطر واحد. مع onTap تُفتح أو تُغيّر
class FactRow extends StatelessWidget {
  const FactRow(this.name, this.value, {super.key, this.onTap});
  final String name;
  final String value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: onTap != null,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: onTap == null ? 6 : 12),
          child: Row(
            spacing: 12,
            children: [
              // اسم طويل بخط كبير لا يأخذ مكان القيمة
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.45),
                child: Text(name, style: Texts.body.copyWith(color: context.palette.muted)),
              ),
              Expanded(
                child: Text(value, textAlign: TextAlign.end, style: Texts.strong),
              ),
              if (onTap != null)
                Icon(LucideIcons.chevronLeft, size: 20, color: context.palette.muted),
            ],
          ),
        ),
      ),
    ),
  );
}
