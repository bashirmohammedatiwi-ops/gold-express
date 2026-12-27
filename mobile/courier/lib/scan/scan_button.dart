import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// معيّن المسح الذهبي في وسط التنقل. شكله مائل، ومكان لمسه مربع قائم حوله
class ScanButton extends StatelessWidget {
  const ScanButton({super.key});

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: 'امسح أي ملصق',
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => context.go('/scan'),
      child: SizedBox(
        width: 78,
        height: 66,
        child: OverflowBox(
          maxHeight: 120,
          child: Transform.translate(
            offset: const Offset(0, -10),
            child: Diamond(
              side: 68,
              color: context.palette.panel,
              child: const Diamond(
                side: 54,
                color: Palette.gold,
                child: Icon(LucideIcons.scanBarcode, size: 28, color: Palette.onGold),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
