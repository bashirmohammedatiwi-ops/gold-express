import 'dart:async';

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
    this.revealSelection = false,
  });
  final List<(T, String)> options;
  final T? chosen;
  final ValueChanged<T> onChoose;

  /// كلها ظاهرة في أسطر، لما لا بد أن يختار منه
  final bool wraps;

  /// يمكن أن تفتح الرئيسية تبويباً خارج الجزء المرئي من قائمة أفقية.
  final bool revealSelection;

  @override
  Widget build(BuildContext context) {
    final chips = [
      for (final (option, label) in options)
        if (revealSelection && !wraps && option == chosen)
          _RevealChip(
            key: ValueKey(option),
            child: _Chip(label, isChosen: true, onTap: () => onChoose(option)),
          )
        else
          _Chip(label, isChosen: option == chosen, onTap: () => onChoose(option)),
    ];
    if (wraps) {
      return Wrap(spacing: 8, runSpacing: 8, children: chips);
    }
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(spacing: 8, children: chips),
    );
  }
}

/// تحريك الشريط وحده، من دون القفز بموضع القائمة العمودي.
class _RevealChip extends StatefulWidget {
  const _RevealChip({super.key, required this.child});
  final Widget child;
  @override
  State<_RevealChip> createState() => _RevealChipState();
}

class _RevealChipState extends State<_RevealChip> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final bar = Scrollable.maybeOf(context, axis: Axis.horizontal);
      final chip = context.findRenderObject();
      final viewport = bar?.context.findRenderObject();
      if (bar == null ||
          chip is! RenderBox ||
          viewport is! RenderBox ||
          !chip.hasSize ||
          !bar.position.hasViewportDimension) {
        return;
      }
      final x = chip.localToGlobal(Offset.zero, ancestor: viewport).dx;
      if (x < 0 || x + chip.size.width > bar.position.viewportDimension) {
        unawaited(bar.position.ensureVisible(chip, alignment: 0.5));
      }
    });
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

class _Chip extends StatelessWidget {
  const _Chip(this.label, {required this.isChosen, required this.onTap});
  final String label;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final isBlue = Ground.of(context).isBlue;
    final (fill, color) = switch ((isBlue, isChosen)) {
      (true, true) => (Palette.onHero, Palette.day.brand),
      (true, false) => (Ground.veil, Palette.onHero),
      (false, true) => (palette.brand, Palette.onHero),
      (false, false) => (palette.panel, palette.ink),
    };
    return Semantics(
      button: true,
      selected: isChosen,
      child: Material(
        color: fill,
        // على البطاقة لون الأرض واحد، فبلا حافة لا يُعرف أن ما لم يُختر زر
        shape: RoundedRectangleBorder(
          borderRadius: Shape.control,
          side: isBlue || isChosen ? BorderSide.none : BorderSide(color: palette.controlLine),
        ),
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
