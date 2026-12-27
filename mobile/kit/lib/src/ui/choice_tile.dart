import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'diamond.dart';
import 'feedback.dart';
import 'theme.dart';

/// مربع كبير بأيقونته، تصيبه إبهام واحدة وهو يمشي
class ChoiceTile extends StatelessWidget {
  const ChoiceTile(
    this.label, {
    super.key,
    this.count,
    this.note,
    required this.icon,
    required this.onTap,
    this.tone = Tone.neutral,
  });
  final String label;

  /// كم فيه، برقم كبير مقابل أيقونته
  final int? count;

  /// ماذا يحدث بعده
  final String? note;
  final IconData icon;
  final Tone tone;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => _Plate(
    onTap: onTap,
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 104),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          spacing: 8,
          children: [
            Row(
              spacing: 8,
              children: [
                DiamondIcon(icon, tone: tone),
                if (count case final count?)
                  Expanded(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: AlignmentDirectional.centerEnd,
                      child: Text(formatNumber(count), style: Texts.figure.copyWith(fontSize: 32)),
                    ),
                  ),
              ],
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: Texts.strong.copyWith(fontSize: 18, height: 1.4)),
                if (note case final note?)
                  Text(note, style: Texts.small.copyWith(color: context.palette.muted)),
              ],
            ),
          ],
        ),
      ),
    ),
  );
}

/// أيقونة على معيّن بلون معناها
class DiamondIcon extends StatelessWidget {
  const DiamondIcon(this.icon, {super.key, this.tone = Tone.neutral}) : _isBack = false;

  /// راجعة إلى التاجر
  const DiamondIcon.back(this.icon, {super.key}) : tone = Tone.neutral, _isBack = true;
  final IconData icon;
  final Tone tone;
  final bool _isBack;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final (fill, color) = switch (tone) {
      _ when _isBack => (palette.backWash, palette.back),
      Tone.neutral => (palette.tint, palette.link),
      Tone.good => (palette.goodWash, palette.good),
      Tone.warn => (palette.goldWash, palette.goldText),
      Tone.bad => (palette.badWash, palette.bad),
    };
    return SizedBox.square(
      dimension: 46,
      child: Diamond(
        side: 34,
        color: fill,
        child: Icon(icon, size: 23, color: color),
      ),
    );
  }
}

/// سطر من اختيارات واحد منها يُختار. معيّنه يصير ذهبياً
class ChoiceRow extends StatelessWidget {
  const ChoiceRow(this.label, {super.key, this.note, required this.isChosen, required this.onTap});
  final String label;
  final String? note;
  final bool isChosen;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return _Plate(
      isChosen: isChosen,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 60),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            spacing: 12,
            children: [
              Expanded(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(label, style: Texts.strong.copyWith(height: 1.4)),
                    if (note case final note?)
                      Text(note, style: Texts.small.copyWith(color: palette.muted)),
                  ],
                ),
              ),
              Diamond(
                side: 14,
                color: isChosen ? Palette.gold : Colors.transparent,
                edge: isChosen ? null : BorderSide(color: palette.controlLine, width: 2),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// اللوح الذي تحت الاختيار، وحافته إذا اختير. isChosen غائبة: يفتح ولا يُختار
class _Plate extends StatelessWidget {
  const _Plate({this.isChosen, required this.onTap, required this.child});
  final bool? isChosen;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final isLit = isChosen ?? false;
    return MergeSemantics(
      child: Semantics(
        button: true,
        selected: isChosen,
        child: Material(
          color: isLit ? palette.tint : palette.wash,
          shape: RoundedRectangleBorder(
            borderRadius: context.shape.card,
            side: isLit ? BorderSide(color: palette.brand, width: 2) : BorderSide.none,
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: onTap, child: child),
        ),
      ),
    );
  }
}

/// مربعات في صفين. الفردي الأخير يأخذ نصف العرض مثل غيره
class TileGrid extends StatelessWidget {
  const TileGrid(this.tiles, {super.key});
  final List<ChoiceTile> tiles;

  @override
  Widget build(BuildContext context) => Column(
    spacing: 10,
    children: [
      for (var at = 0; at < tiles.length; at += 2)
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: [
              Expanded(child: tiles[at]),
              Expanded(child: tiles.elementAtOrNull(at + 1) ?? const SizedBox.shrink()),
            ],
          ),
        ),
    ],
  );
}
