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
    this.scrollBelow = false,
    this.sliver,
    required this.children,
  }) : assert(!fills || sliver == null),
       assert(!scrollBelow || (sliver == null && below != null && !fills && !isBlue && !isAlarm));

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

  /// يبقى الاسم والأزرار في المتناول بينما تتحرك أرقام الرئيسية مع المحتوى.
  final bool scrollBelow;
  final List<Widget> children;

  /// قائمة طويلة بعد أدوات الشاشة. تشترك معها في التمرير من دون بناء كل عناصرها.
  final Widget? sliver;

  /// خط أكبر من هذا يأخذ معه الرأس نصف الشاشة، فينزلق مع المحتوى بدل أن يثبت فوقه
  static const _largeText = 1.5;

  @override
  Widget build(BuildContext context) {
    final movesHeader = !scrollBelow && MediaQuery.textScalerOf(context).scale(1) > _largeText;
    final header = ScreenHeader(this);
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    final footer = keyboard > 0 ? footerWhileTyping ?? this.footer : this.footer;
    // ما تحت المحتوى حين لا زر ثابتاً تحته: حافة الهاتف، أو بروز المعيّن الذهبي
    final under = footer.isEmpty ? MediaQuery.paddingOf(context).bottom : 0.0;
    Widget body;
    if (sliver case final list?) {
      body = _lazy(under, movesHeader ? header : null, list);
    } else if (movesHeader) {
      body = SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        child: Column(
          children: [
            header,
            _content(under, minHeight: fills ? 0 : null),
          ],
        ),
      );
    } else {
      body = fills ? _filled(under) : _scrolled(under);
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

  Widget _lazy(double under, Widget? header, Widget list) => CustomScrollView(
    physics: const AlwaysScrollableScrollPhysics(),
    slivers: [
      if (header != null) SliverToBoxAdapter(child: header),
      if (children.isNotEmpty)
        SliverToBoxAdapter(
          child: ReadingColumn(
            padding: const EdgeInsets.fromLTRB(Shape.side, Shape.side, Shape.side, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 14,
              children: children,
            ),
          ),
        ),
      SliverLayoutBuilder(
        builder: (context, constraints) {
          final width = constraints.crossAxisExtent;
          final inset =
              Shape.side + (width > ReadingColumn.widest ? (width - ReadingColumn.widest) / 2 : 0);
          return SliverPadding(
            padding: EdgeInsets.fromLTRB(
              inset,
              children.isEmpty ? Shape.side : 0,
              inset,
              24 + under,
            ),
            sliver: list,
          );
        },
      ),
    ],
  );

  Widget _scrolled(double under) => SingleChildScrollView(
    physics: const AlwaysScrollableScrollPhysics(),
    child: scrollBelow
        ? Column(children: [ScrollingHeaderBody(below!), _content(under)])
        : _content(under),
  );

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
