import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'theme.dart';

/// واحد من قليل: أقسام قائمة، أو سبب. لا شيء مختار أثناء البحث
class ChoiceChips<T> extends StatelessWidget {
  const ChoiceChips({
    super.key,
    required this.options,
    required this.chosen,
    required this.onChoose,
    this.wraps = false,
  });
  final List<(T, String)> options;
  final T? chosen;
  final ValueChanged<T> onChoose;

  /// كلها ظاهرة في أسطر، لما لا بد أن يختار منه
  final bool wraps;

  @override
  Widget build(BuildContext context) {
    final chips = [
      for (final (option, label) in options)
        _Chip(label, isChosen: option == chosen, onTap: () => onChoose(option)),
    ];
    if (wraps) {
      return Wrap(alignment: WrapAlignment.center, spacing: 8, runSpacing: 8, children: chips);
    }
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(spacing: 8, children: chips),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip(this.label, {required this.isChosen, required this.onTap});
  final String label;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final (fill, color) = switch ((Ground.of(context).isBlue, isChosen)) {
      (true, true) => (Palette.onHero, Palette.day.brand),
      (true, false) => (Ground.veil, Palette.onHero),
      (false, true) => (palette.brand, Palette.onHero),
      (false, false) => (palette.wash, palette.ink),
    };
    return Semantics(
      button: true,
      selected: isChosen,
      child: Material(
        color: fill,
        borderRadius: Shape.control,
        child: InkWell(
          borderRadius: Shape.control,
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 10),
            child: Text(
              label,
              style: Texts.body.copyWith(fontWeight: FontWeight.w700, color: color),
            ),
          ),
        ),
      ),
    );
  }
}
