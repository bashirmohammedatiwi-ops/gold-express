import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'theme.dart';

/// ما يُطلب أحياناً: سطر يفتحه عند الحاجة
class Disclosure extends StatelessWidget {
  const Disclosure(this.title, {super.key, required this.children});
  final String title;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final color = Ground.of(context).isBlue ? Palette.onHero : null;
    return ListTileTheme.merge(
      // أثر الضغط بزوايا البطاقات
      shape: RoundedRectangleBorder(borderRadius: context.shape.control),
      child: ExpansionTile(
        title: Text(title, style: Texts.strong),
        shape: const Border(),
        textColor: color,
        collapsedTextColor: color,
        iconColor: color,
        collapsedIconColor: color,
        tilePadding: const EdgeInsets.symmetric(horizontal: 4),
        childrenPadding: const EdgeInsets.only(bottom: 8),
        // ما كُتب داخله يبقى إذا أُغلق
        maintainState: true,
        children: children,
      ),
    );
  }
}
