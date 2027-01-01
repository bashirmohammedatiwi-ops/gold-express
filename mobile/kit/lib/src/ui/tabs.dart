import 'package:material_ui/material_ui.dart';

import 'diamond.dart';
import 'theme.dart';

class AppTab {
  const AppTab(this.icon, this.label, {this.waiting = 0});
  final IconData icon;
  final String label;

  /// كم ينتظره فيها
  final int waiting;
}

/// التنقل ثابت أسفل الشاشة. يشير الخط القصير إلى القسم المفتوح.
class AppTabBar extends StatelessWidget {
  const AppTabBar({
    super.key,
    required this.tabs,
    required this.shown,
    required this.onOpen,
    this.middle,
  });
  final List<AppTab> tabs;

  /// زر عمل في وسط التنقل، لا شاشة أولى
  final Widget? middle;
  final int shown;
  final ValueChanged<int> onOpen;

  @override
  Widget build(BuildContext context) => Material(
    color: context.palette.panel,
    child: SafeArea(
      top: false,
      child: Row(
        children: middle == null
            ? _buttons(0, tabs.length)
            // نصفان متساويان، فيبقى الزر في الوسط ولو كان عددها فردياً
            : [_half(0, _firstHalf), middle!, _half(_firstHalf, tabs.length)],
      ),
    ),
  );

  int get _firstHalf => (tabs.length + 1) ~/ 2;

  Widget _half(int from, int to) => Expanded(child: Row(children: _buttons(from, to)));

  List<Widget> _buttons(int from, int to) => [
    for (final (index, tab) in tabs.indexed)
      if (index >= from && index < to)
        Expanded(
          child: _TabButton(tab, isShown: index == shown, onTap: () => onOpen(index)),
        ),
  ];
}

/// المعيّن الذهبي في وسط التنقل: أكثر ما يُعمل في التطبيق. شكله مائل، ومكان لمسه مربع قائم حوله
class BarDiamond extends StatelessWidget {
  const BarDiamond(this.icon, this.label, {super.key, required this.onTap, this.isNamed = false});
  final IconData icon;
  final String label;

  /// اسمه تحته مثل ما حوله. وبلا اسم لمن يعرفه من شكله
  final bool isNamed;
  final VoidCallback onTap;

  /// ما يبرز منه فوق التنقل، على آخر المحتوى
  static const rise = 34.0;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: label,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: SizedBox(
        width: 78,
        height: 66,
        child: Stack(
          clipBehavior: Clip.none,
          alignment: Alignment.bottomCenter,
          children: [
            Positioned.fill(
              child: OverflowBox(
                maxHeight: 120,
                child: Transform.translate(
                  offset: Offset(0, isNamed ? -29 : -10),
                  child: Diamond(
                    side: isNamed ? 52 : 68,
                    color: context.palette.panel,
                    child: Diamond(
                      side: isNamed ? 40 : 54,
                      color: Palette.gold,
                      child: Icon(icon, size: 28, color: Palette.onGold),
                    ),
                  ),
                ),
              ),
            ),
            if (isNamed)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: ExcludeSemantics(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      label,
                      style: Texts.small.copyWith(
                        color: context.palette.ink,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    ),
  );
}

/// الشاشات الأولى وتنقلها تحتها. ليست Scaffold، فالرسالة العابرة تظهر فوق الزر الثابت لا عليه
class TabbedScreens extends StatefulWidget {
  const TabbedScreens({super.key, required this.child, required this.bar, required this.onBack});
  final Widget child;

  /// غائب لمن له شاشة أولى واحدة
  final AppTabBar? bar;

  /// زر الرجوع في الهاتف من أول شاشة في القسم. null في القسم الذي يبدأ به: يخرج من التطبيق
  final VoidCallback? onBack;

  static TabbedScreensState? of(BuildContext context) =>
      context.findAncestorStateOfType<TabbedScreensState>();

  @override
  State<TabbedScreens> createState() => TabbedScreensState();
}

class TabbedScreensState extends State<TabbedScreens> {
  bool _isHidden = false;

  /// يختفي التنقل ما دام في وسط خطوات. يُنادى أيضاً عند إغلاق شاشتها، فينتظر نهاية الرسم
  void hideBar({required bool isHidden}) => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted && isHidden != _isHidden) setState(() => _isHidden = isHidden);
  });

  @override
  Widget build(BuildContext context) {
    // لوحة المفاتيح تغطيه، فيأخذ المحتوى مكانه
    final isTyping = MediaQuery.viewInsetsOf(context).bottom > 0;
    final bar = _isHidden || isTyping ? null : widget.bar;
    final around = MediaQuery.of(context);
    return PopScope(
      canPop: widget.onBack == null,
      onPopInvokedWithResult: (didPop, _) => didPop ? null : widget.onBack?.call(),
      child: Column(
        children: [
          Expanded(
            child: MediaQuery(
              data: bar == null
                  ? around
                  : around.copyWith(
                      padding: around.padding.copyWith(
                        bottom: bar.middle == null ? 0 : BarDiamond.rise,
                      ),
                    ),
              // الرسالة العابرة على شاشات كل الأقسام معاً، فلا تتحرك بين الصفحات
              child: HeroMode(enabled: false, child: widget.child),
            ),
          ),
          ?bar,
        ],
      ),
    );
  }
}

class _TabButton extends StatelessWidget {
  const _TabButton(this.tab, {required this.isShown, required this.onTap});
  final AppTab tab;
  final bool isShown;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = isShown ? context.palette.link : context.palette.muted;
    final count = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3);
    return MergeSemantics(
      child: Semantics(
        button: true,
        selected: isShown,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              spacing: 2,
              children: [
                // يبقى الاسم واضحاً بوزن واحد، ويُعرف القسم المفتوح من العلامة أيضاً.
                SizedBox(
                  height: 7,
                  child: Align(
                    alignment: Alignment.topCenter,
                    child: isShown
                        ? Container(
                            width: 24,
                            height: 3,
                            decoration: BoxDecoration(color: color, borderRadius: Shape.pill),
                          )
                        : null,
                  ),
                ),
                Badge(
                  label: Text(
                    '${tab.waiting}',
                    textScaler: count,
                    style: Texts.small.copyWith(height: 1.3),
                  ),
                  // خارج طرف الأيقونة، ويكبر مع الخط فلا يُقص رقمه، إلى حد لا يغطيها
                  offset: const Offset(9, -5),
                  largeSize: count.scale(18),
                  isLabelVisible: tab.waiting > 0,
                  backgroundColor: Palette.gold,
                  textColor: Palette.onGold,
                  child: Icon(tab.icon, size: 23, color: color),
                ),
                // يستفيد الاسم من التكبير حتى يمتلئ عرضه من دون تقطيع الكلمة العربية.
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 2),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      tab.label,
                      maxLines: 1,
                      style: Texts.small.copyWith(color: color, fontWeight: FontWeight.w700),
                    ),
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
