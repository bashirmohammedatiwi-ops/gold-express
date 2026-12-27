import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'diamond.dart';
import 'theme.dart';

/// ختم على ما انتهى: معيّن كبير فيه علامة صح. وما ينتظر غيره ذهبي بساعته
class Stamp extends StatelessWidget {
  const Stamp({super.key}) : isWaiting = false;
  const Stamp.waiting({super.key}) : isWaiting = true;
  final bool isWaiting;

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: 104,
    child: Diamond(
      side: 74,
      // غامق في الليل أيضاً، فالعلامة عليه بيضاء
      color: isWaiting ? Palette.gold : Look.route.day.good,
      child: Icon(
        isWaiting ? LucideIcons.hourglass : LucideIcons.check,
        size: 42,
        color: isWaiting ? Palette.onGold : Palette.onHero,
      ),
    ),
  );
}
