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
      borderRadius: context.shape.control,
      child: InkWell(
        borderRadius: context.shape.control,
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

/// اختيار كبير بأيقونته، بجانب غيره في صفين
class BigChoice extends StatelessWidget {
  const BigChoice(
    this.label, {
    super.key,
    required this.icon,
    required this.isChosen,
    required this.onTap,
  });
  final String label;
  final IconData icon;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final color = isChosen ? palette.link : palette.ink;
    return Semantics(
      button: true,
      selected: isChosen,
      child: Material(
        color: isChosen ? palette.tint : palette.panel,
        shape: RoundedRectangleBorder(
          borderRadius: context.shape.control,
          side: BorderSide(
            color: isChosen ? palette.link : palette.controlLine,
            width: isChosen ? 2 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 96),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: 8,
                children: [
                  Icon(icon, size: 26, color: color),
                  Text(
                    label,
                    textAlign: TextAlign.center,
                    style: Texts.strong.copyWith(color: color),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
