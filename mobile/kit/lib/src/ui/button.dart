import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'theme.dart';

/// gold واحد في الشاشة كحد أقصى: الإجراء الذي ينتظر فعلاً
enum ButtonKind { gold, brand, plain, danger, quiet }

class AppButton extends StatelessWidget {
  const AppButton(
    this.label, {
    super.key,
    required this.onPressed,
    this.kind = ButtonKind.brand,
    this.icon,
    this.isBusy = false,
    this.isSmall = false,
  });

  final String label;

  /// null يعني أن الزر غير متاح الآن
  final VoidCallback? onPressed;
  final ButtonKind kind;
  final IconData? icon;
  final bool isBusy;

  /// بجانب نص، لا أسفل الشاشة
  final bool isSmall;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final shape = context.shape;
    final ground = Ground.of(context);
    final isAlone = shape.isFlat && !ground.isFooter;
    final (Color fill, Color text, Color? edge) = switch (kind) {
      ButtonKind.gold => (Palette.gold, Palette.onGold, null),
      ButtonKind.brand => (palette.brand, Palette.onHero, null),
      ButtonKind.plain when ground.isBlue => (Ground.veil, Palette.onHero, null),
      ButtonKind.plain when shape.isFlat => (palette.tint, palette.link, null),
      ButtonKind.plain => (palette.panel, palette.link, palette.controlLine),
      ButtonKind.danger when shape.isFlat => (palette.badWash, palette.bad, null),
      ButtonKind.danger => (palette.panel, palette.bad, palette.bad),
      ButtonKind.quiet => (Colors.transparent, ground.isBlue ? Palette.onHero : palette.link, null),
    };
    final (Color offFill, Color offText) = ground.isBlue
        ? (Ground.veil, Palette.onHeroMuted)
        : (shape.isFlat ? palette.wash : palette.sand, palette.muted);
    final icon = this.icon;
    return TextButton(
      onPressed: isBusy ? null : onPressed,
      style: TextButton.styleFrom(
        backgroundColor: fill,
        foregroundColor: text,
        disabledBackgroundColor: offFill,
        disabledForegroundColor: offText,
        minimumSize: Size(isSmall ? 48 : double.infinity, isSmall ? 46 : (isAlone ? 50 : 58)),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        textStyle: (isSmall ? Texts.body : Texts.strong).copyWith(fontWeight: FontWeight.w700),
        shape: RoundedRectangleBorder(
          borderRadius: isAlone ? shape.control : shape.action,
          side: edge == null ? BorderSide.none : BorderSide(color: edge),
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        spacing: 10,
        children: [
          if (icon != null && !isBusy) Icon(icon, size: 21),
          Flexible(child: Text(isBusy ? 'لحظة…' : label, textAlign: TextAlign.center)),
        ],
      ),
    );
  }
}
