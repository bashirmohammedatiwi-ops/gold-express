import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'screen_parts.dart';
import 'theme.dart';

/// هاتف قصير: يُطوى فيه ما ليس قراراً، ليبقى ما يقرره المستخدم وزره ظاهرين معاً
bool isShortPhone(BuildContext context) => MediaQuery.sizeOf(context).height < 700;

/// شاشة كاملة: رأس أزرق فيه اسمها، ومحتوى تدخل أول بطاقة منه تحت الرأس، وزرها ثابت أسفلها
class AppScreen extends StatelessWidget {
  const AppScreen({
    super.key,
    required this.title,
    this.subtitle,
    this.heading,
    this.below,
    this.hero,
    this.onBack,
    this.actions = const [],
    this.startsWithCard = true,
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

  /// أهم ما في الشاشة، على أزرق الرأس. ينزلق مع المحتوى فلا يضيق المكان عند الكتابة
  final Widget? hero;
  final VoidCallback? onBack;
  final List<Widget> actions;
  final bool startsWithCard;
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

  /// مقدار دخول أول بطاقة تحت الرأس
  static const _lap = 40.0;

  /// خط أكبر من هذا يأخذ معه الرأس نصف الشاشة، فينزلق مع المحتوى بدل أن يثبت فوقه
  static const _largeText = 1.5;

  @override
  Widget build(BuildContext context) {
    final shape = context.shape;
    final isLarge = MediaQuery.textScalerOf(context).scale(1) > _largeText;
    final header = ScreenHeader(this);
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    final footer = keyboard > 0 ? footerWhileTyping ?? this.footer : this.footer;
    final movesHeader = shape.isFlat && isLarge;
    Widget body = fills ? _filled(shape) : _scrolled(context);
    if (movesHeader) {
      body = SingleChildScrollView(
        physics: const AlwaysScrollableScrollPhysics(),
        child: Column(
          children: [
            header,
            _content(shape, minHeight: fills ? 0 : null),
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
          Expanded(
            child: ClipRect(clipper: const _BesideOnly(), child: body),
          ),
        ],
      ),
    );
  }

  Widget _scrolled(BuildContext context) {
    final shape = context.shape;
    return SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      clipBehavior: Clip.none,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (hero case final hero?)
            BluePiece(
              child: ReadingColumn(
                padding: EdgeInsets.fromLTRB(shape.side, 4, shape.side, 12),
                child: hero,
              ),
            ),
          Stack(
            children: [
              if (_isLapped(shape))
                Positioned(top: 0, left: 0, right: 0, height: _lap, child: BluePiece()),
              _content(shape),
            ],
          ),
        ],
      ),
    );
  }

  Widget _filled(Shape shape) => LayoutBuilder(
    builder: (context, room) => SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      child: _content(shape, minHeight: room.maxHeight),
    ),
  );

  bool _isLapped(Shape shape) => startsWithCard && !shape.isFlat;

  Widget _content(Shape shape, {double? minHeight}) => ReadingColumn(
    padding: EdgeInsets.fromLTRB(shape.side, _isLapped(shape) ? 8 : shape.side, shape.side, 24),
    minHeight: minHeight,
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 14, children: children),
  );
}

/// يقص ما فوق المحتوى وتحته، ويترك بكسلاً على جانبيه، فلا يبقى خط فاتح على حافة الأزرق
class _BesideOnly extends CustomClipper<Rect> {
  const _BesideOnly();

  @override
  Rect getClip(Size size) => Rect.fromLTRB(-1, 0, size.width + 1, size.height);

  @override
  bool shouldReclip(_BesideOnly oldClipper) => false;
}
