import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// مبلغ الشاشة على أزرق رأسها، واسمه فوقه
class HeroAmount extends StatelessWidget {
  const HeroAmount(this.amount, {super.key, this.label, this.note});
  final int amount;
  final String? label;

  /// ما يفسّره تحته
  final String? note;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.body.copyWith(color: Palette.onHeroMuted);
    return MergeSemantics(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (label case final label?) Text(label, style: muted),
          FittedBox(
            child: Text(
              formatNumber(amount),
              style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
            ),
          ),
          if (note case final note?) Text(note, style: muted),
        ],
      ),
    );
  }
}
