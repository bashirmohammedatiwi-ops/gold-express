import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'theme.dart';

/// لوحة أرقام كبيرة لإبهام واحدة وهو واقف. ترتيبها كلوحة الهاتف في اللغتين
class NumberPad extends StatelessWidget {
  const NumberPad({super.key, required this.onDigits, required this.onErase});

  /// رقم واحد، أو ثلاثة أصفار
  final ValueChanged<String> onDigits;
  final VoidCallback onErase;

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
                          label: 'امسح رقماً',
                          onTap: onErase,
                          child: const Icon(LucideIcons.delete, size: 24),
                        )
                      : _Key(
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
  const _Key({this.label, required this.onTap, required this.child});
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
          borderRadius: context.shape.control,
          clipBehavior: Clip.antiAlias,
          textStyle: TextStyle(color: color),
          child: IconTheme.merge(
            data: IconThemeData(color: color),
            child: InkWell(
              onTap: onTap,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 56),
                child: Center(child: child),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
