import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'screen_parts.dart';
import 'theme.dart';

/// هاتف قصير: يُطوى فيه ما ليس قراراً، ليبقى ما يقرره المستخدم وزره ظاهرين معاً
bool isShortPhone(BuildContext context) => MediaQuery.sizeOf(context).height < 700;

/// شاشة كاملة: رأس أزرق فيه اسمها، ومحتوى تحته، وزرها ثابت أسفلها
class AppScreen extends StatelessWidget {
  const AppScreen({
    super.key,
    required this.title,
    this.subtitle,
    this.heading,
    this.below,
    this.onBack,
    this.actions = const [],
    this.onRefresh,
    this.footer = const [],
    this.footerWhileTyping,
    this.isBlue = false,
    this.isAlarm = false,
    this.fills = false,
    required this.children,
  });

  final String title;
  final String? subtitle;

  /// بدل الاسم في الرأس، كخانة البحث. الاسم يبقى لقارئ الشاشة
  final Widget? heading;

  /// تحت الاسم وفي الرأس نفسه
  final Widget? below;

  final VoidCallback? onBack;
  final List<Widget> actions;
  final Future<void> Function()? onRefresh;
  final List<Widget> footer;

  /// ما يبقى من أزرار الأسفل فوق لوحة المفاتيح، إذا كانت كلها تضيّق على الحقل. null: تبقى كلها
  final List<Widget>? footerWhileTyping;

  /// الشاشة كلها بلون الرأس، لما يعمل فيه وعينه على رقم واحد
  final bool isBlue;

  /// رأسها أحمر: خطر عليه الآن
  final bool isAlarm;

  /// المحتوى يملأ ارتفاع الشاشة إذا كان أقصر منها، فيتمدد ما فيه من Expanded
  final bool fills;
  final List<Widget> children;

  /// خط أكبر من هذا يأخذ معه الرأس نصف الشاشة، فينزلق مع المحتوى بدل أن يثبت فوقه
  static const _largeText = 1.5;

  @override
  Widget build(BuildContext context) {
    final movesHeader = MediaQuery.textScalerOf(context).scale(1) > _largeText;
    final header = ScreenHeader(this);
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    final footer = keyboard > 0 ? footerWhileTyping ?? this.footer : this.footer;
    // ما تحت المحتوى حين لا زر ثابتاً تحته: حافة الهاتف، أو بروز المعيّن الذهبي
    final under = footer.isEmpty ? MediaQuery.paddingOf(context).bottom : 0.0;
    Widget body = fills ? _filled(under) : _scrolled(under);
    if (movesHeader) {
      body = SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        child: Column(
          children: [
            header,
            _content(under, minHeight: fills ? 0 : null),
          ],
        ),
      );
    }
    if (onRefresh case final onRefresh?) {
      body = RefreshIndicator(onRefresh: onRefresh, child: body);
    }
    if (isBlue) {
      body = Ground(
        isBlue: true,
        child: DefaultTextStyle.merge(
          style: const TextStyle(color: Palette.onHero),
          child: body,
        ),
      );
    }
    return Scaffold(
      backgroundColor: isBlue ? context.palette.hero : null,
      // الرسالة العابرة تظهر فوق الزر الثابت لا عليه. ومكانه هذا لا يرتفع وحده فوق لوحة المفاتيح
      bottomNavigationBar: footer.isEmpty
          ? null
          : Padding(
              padding: EdgeInsets.only(bottom: keyboard),
              child: ScreenFooter(footer, isBlue: isBlue),
            ),
      body: Column(
        children: [
          if (!movesHeader) header,
          Expanded(child: body),
        ],
      ),
    );
  }

  Widget _scrolled(double under) =>
      SingleChildScrollView(physics: const AlwaysScrollableScrollPhysics(), child: _content(under));

  Widget _filled(double under) => LayoutBuilder(
    builder: (context, room) => SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      child: _content(under, minHeight: room.maxHeight),
    ),
  );

  Widget _content(double under, {double? minHeight}) => ReadingColumn(
    padding: EdgeInsets.fromLTRB(Shape.side, Shape.side, Shape.side, 24 + under),
    minHeight: minHeight,
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: children),
  );
}
