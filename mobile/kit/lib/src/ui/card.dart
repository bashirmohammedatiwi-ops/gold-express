import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'theme.dart';

enum CardTone { plain, waiting, good, bad }

class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.children,
    this.tone = CardTone.plain,
    this.padding = const EdgeInsets.symmetric(horizontal: side, vertical: 16),
    this.spacing = 10,
    this.isRaised = false,
  });

  /// أسطر بينها خط رفيع، كل سطر [LineRow]
  factory AppCard.rows(List<Widget> rows, {Key? key}) => AppCard(
    key: key,
    padding: const EdgeInsets.symmetric(horizontal: side),
    spacing: 0,
    children: [
      for (final (index, row) in rows.indexed) ...[if (index > 0) const _Line(), row],
    ],
  );

  static const side = 20.0;

  static const _shade = [
    BoxShadow(color: Color(0x14000000), offset: Offset(0, 1), blurRadius: 2),
    BoxShadow(color: Color(0x33000000), offset: Offset(0, 12), blurRadius: 24, spreadRadius: -16),
  ];

  final List<Widget> children;
  final CardTone tone;
  final EdgeInsets padding;
  final double spacing;

  /// ورقة فوق غيرها ولو كانت على البياض، لما ينتظره الآن
  final bool isRaised;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    // اللوح على البياض بلا ظل. وعلى الأزرق يرتفع عنه كالبطاقة
    final isRaised = this.isRaised || Ground.of(context).isBlue;
    final (fill, edge) = switch (tone) {
      CardTone.plain when !isRaised => (palette.wash, palette.wash),
      CardTone.plain => (palette.panel, palette.panel),
      CardTone.waiting => (palette.goldWash, Palette.gold),
      CardTone.good => (palette.goodWash, palette.good),
      CardTone.bad => (palette.badWash, palette.badWash),
    };
    return DecoratedBox(
      decoration: BoxDecoration(borderRadius: Shape.card, boxShadow: isRaised ? _shade : null),
      // Material هنا ليظهر أثر الضغط على الأسطر داخل البطاقة
      child: Material(
        color: fill,
        shape: RoundedRectangleBorder(
          borderRadius: Shape.card,
          side: BorderSide(color: edge),
        ),
        clipBehavior: Clip.antiAlias,
        child: Ground(
          child: Padding(
            padding: padding,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: spacing,
              children: children,
            ),
          ),
        ),
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line();
  @override
  Widget build(BuildContext context) =>
      ColoredBox(color: context.palette.line, child: const SizedBox(height: 1));
}

/// سطر في بطاقة: علامته، ثم ما هو، ثم ما بجانبه. مع onTap يُفتح كله بضغطة
class LineRow extends StatelessWidget {
  const LineRow({
    super.key,
    required this.title,
    this.label,
    this.detail,
    this.note,
    this.mark,
    this.aside,
    this.onTap,
  });

  final String title;

  /// اسم القيمة فوقها
  final String? label;
  final String? detail;
  final String? note;
  final Widget? mark;

  /// غائب مع onTap يعني سهم الفتح
  final Widget? aside;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.small.copyWith(color: context.palette.muted);
    final small = [
      if (detail case final detail?) Text(detail, style: Texts.small),
      if (note case final note?) Text(note, style: muted),
    ];
    final aside =
        this.aside ?? (onTap == null ? null : const Icon(LucideIcons.chevronLeft, size: 22));
    return _RowInk(
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 13),
          child: Row(
            spacing: 13,
            children: [
              ?mark,
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (label case final label?) Text(label, style: muted),
                    Text(title, style: Texts.strong),
                    ...small,
                  ],
                ),
              ),
              if (aside != null) _Aside(aside),
            ],
          ),
        ),
      ),
    );
  }
}

/// أثر الضغط يملأ السطر من حافة البطاقة إلى حافتها، وهي تقص زواياه
/// ما بجانب السطر لا يأخذ أكثر من نصفه: تاريخ قديم طويل ينزل إلى سطرين ولا يخرج من الشاشة
class _Aside extends StatelessWidget {
  const _Aside(this.child);
  final Widget child;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.42),
    child: DefaultTextStyle.merge(textAlign: TextAlign.end, child: child),
  );
}

class _RowInk extends InkWell {
  const _RowInk({super.onTap, super.child});

  @override
  RectCallback getRectCallback(RenderBox referenceBox) =>
      () => Rect.fromLTRB(
        -AppCard.side,
        0,
        referenceBox.size.width + AppCard.side,
        referenceBox.size.height,
      );
}

/// اسم ما تحته من البطاقات
class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.isOnHero = false});
  final String text;
  final bool isOnHero;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Text(text, style: isOnHero ? Texts.title.copyWith(color: Palette.onHero) : Texts.title),
  );
}
