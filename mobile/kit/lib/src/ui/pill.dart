import 'package:material_ui/material_ui.dart';

import 'theme.dart';

enum PillTone { plain, moving, waiting, good, bad }

/// حال الشيء بكلمتين على لونه. waiting وحده ذهبي ممتلئ: ينتظرك أنت
class Pill extends StatelessWidget {
  const Pill(this.text, {super.key, this.tone = PillTone.plain});
  final String text;
  final PillTone tone;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final (fill, color) = switch (tone) {
      PillTone.plain => (palette.tint, palette.link),
      PillTone.moving => (palette.goldWash, palette.goldText),
      PillTone.waiting => (Palette.gold, Palette.onGold),
      PillTone.good => (palette.goodWash, palette.good),
      PillTone.bad => (palette.badWash, palette.bad),
    };
    return DecoratedBox(
      decoration: BoxDecoration(color: fill, borderRadius: context.shape.pill),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
        child: Text(
          text,
          style: Texts.small.copyWith(color: color, fontWeight: FontWeight.w700),
        ),
      ),
    );
  }
}
