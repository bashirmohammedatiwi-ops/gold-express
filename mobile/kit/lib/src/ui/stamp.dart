import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'diamond.dart';
import 'feedback.dart';
import 'ground.dart';
import 'theme.dart';

/// ختم على ما صار: معيّن كبير بلون معناه. بلا أيقونة هو علامة صح
class Stamp extends StatelessWidget {
  const Stamp({super.key}) : icon = LucideIcons.check, tone = Tone.good;
  const Stamp.waiting({super.key}) : icon = LucideIcons.hourglass, tone = Tone.warn;
  const Stamp.of(this.icon, {super.key, required this.tone});
  final IconData icon;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    // الألوان الغامقة في الليل أيضاً، فالعلامة عليها بيضاء
    final (fill, color) = switch (tone) {
      Tone.good => (Look.route.day.good, Palette.onHero),
      Tone.bad => (Look.route.day.bad, Palette.onHero),
      Tone.warn || Tone.neutral => (Palette.gold, Palette.onGold),
    };
    return SizedBox.square(
      dimension: 104,
      child: Diamond(
        side: 74,
        color: fill,
        child: Icon(icon, size: 42, color: color),
      ),
    );
  }
}

/// أين صار: ختمه، وسطر كبير، وما يعنيه
class Milestone extends StatelessWidget {
  const Milestone(this.title, {super.key, required this.stamp, this.text});
  final Stamp stamp;
  final String title;
  final String? text;

  @override
  Widget build(BuildContext context) {
    final isBlue = Ground.of(context).isBlue;
    return MergeSemantics(
      child: Column(
        spacing: 8,
        children: [
          stamp,
          Text(
            title,
            textAlign: TextAlign.center,
            style: Texts.title.copyWith(fontSize: 26, color: isBlue ? Palette.onHero : null),
          ),
          if (text case final text?)
            Text(
              text,
              textAlign: TextAlign.center,
              style: Texts.body.copyWith(
                color: isBlue ? Palette.onHeroMuted : context.palette.muted,
              ),
            ),
        ],
      ),
    );
  }
}
