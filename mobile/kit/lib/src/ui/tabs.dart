import 'package:material_ui/material_ui.dart';

import 'theme.dart';

class AppTab {
  const AppTab(this.icon, this.label);
  final IconData icon;
  final String label;
}

/// التنقل بين الشاشات الأولى، ثابت أسفل الشاشة. المعيّن الذهبي تحت المفتوحة
class AppTabBar extends StatelessWidget {
  const AppTabBar({super.key, required this.tabs, required this.shown, required this.onOpen});
  final List<AppTab> tabs;
  final int shown;
  final ValueChanged<int> onOpen;

  @override
  Widget build(BuildContext context) => Material(
    color: context.palette.panel,
    child: SafeArea(
      top: false,
      child: Row(
        children: [
          for (final (index, tab) in tabs.indexed)
            Expanded(
              child: _TabButton(tab, isShown: index == shown, onTap: () => onOpen(index)),
            ),
        ],
      ),
    ),
  );
}

class _TabButton extends StatelessWidget {
  const _TabButton(this.tab, {required this.isShown, required this.onTap});
  final AppTab tab;
  final bool isShown;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = isShown ? context.palette.link : context.palette.muted;
    return MergeSemantics(
      child: Semantics(
        button: true,
        selected: isShown,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.only(top: 9, bottom: 6),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              spacing: 2,
              children: [
                Icon(tab.icon, size: 23, color: color),
                Text(
                  tab.label,
                  style: Texts.small.copyWith(
                    color: color,
                    fontWeight: isShown ? FontWeight.w700 : FontWeight.w500,
                  ),
                ),
                Transform.rotate(
                  angle: 0.785,
                  child: ColoredBox(
                    color: isShown ? Palette.gold : Colors.transparent,
                    child: const SizedBox.square(dimension: 6),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
