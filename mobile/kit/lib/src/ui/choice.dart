import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// أقسام قائمة، في الرأس الأزرق. واحد منها مفتوح، أو لا شيء أثناء البحث
class HeaderChoice<T> extends StatelessWidget {
  const HeaderChoice({
    super.key,
    required this.options,
    required this.chosen,
    required this.onChoose,
  });
  final List<(T, String)> options;
  final T? chosen;
  final ValueChanged<T> onChoose;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    child: Row(
      spacing: 8,
      children: [
        for (final (option, label) in options)
          _Chip(label, isChosen: option == chosen, onTap: () => onChoose(option)),
      ],
    ),
  );
}

class _Chip extends StatelessWidget {
  const _Chip(this.label, {required this.isChosen, required this.onTap});
  final String label;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: isChosen,
    child: Material(
      color: isChosen ? Palette.onHero : Palette.onHero.withValues(alpha: 0.12),
      borderRadius: Corners.control,
      child: InkWell(
        borderRadius: Corners.control,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 10),
          child: Text(
            label,
            style: Texts.body.copyWith(
              fontWeight: FontWeight.w700,
              color: isChosen ? Palette.day.brand : Palette.onHero,
            ),
          ),
        ),
      ),
    ),
  );
}
