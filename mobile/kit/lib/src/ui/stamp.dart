import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'diamond.dart';
import 'theme.dart';

/// ختم النجاح: معيّن كبير فيه علامة صح
class Stamp extends StatelessWidget {
  const Stamp({super.key});

  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: 104,
    child: Diamond(
      side: 74,
      // غامق في الليل أيضاً، فالعلامة عليه بيضاء
      color: Look.route.day.good,
      child: const Icon(LucideIcons.check, size: 42, color: Palette.onHero),
    ),
  );
}
