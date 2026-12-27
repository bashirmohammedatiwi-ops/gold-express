import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// ما تحت القطعة: أزرق الشاشة أو بياضها، وهل هي بين أزرار الأسفل. الزر واللوح يختاران لونهما منه
class Ground extends InheritedWidget {
  const Ground({super.key, this.isBlue = false, this.isFooter = false, required super.child});
  final bool isBlue;
  final bool isFooter;

  /// لوح أو زر هادئ فوق الأزرق
  static final veil = Palette.onHero.withValues(alpha: 0.13);

  static Ground of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<Ground>() ?? const Ground(child: SizedBox());

  @override
  bool updateShouldNotify(Ground old) => isBlue != old.isBlue || isFooter != old.isFooter;
}
