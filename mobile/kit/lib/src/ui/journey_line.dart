import 'package:material_ui/material_ui.dart';

import 'diamond.dart';
import 'theme.dart';

/// طريق شيء من أوله إلى آخره على ورقة بيضاء: ما مضى ممتلئ، والآن ذهبي، وآخره أخضر
class JourneyLine extends StatelessWidget {
  const JourneyLine({super.key, required this.names, required this.at, this.showsNames = false});
  final List<String> names;
  final int at;

  /// في صفحته. وفي القائمة الخط وحده، وتحته حاله بالكلام
  final bool showsNames;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final hasNames = showsNames && MediaQuery.textScalerOf(context).scale(1) <= 1.3;
    return Semantics(
      label: '${names[at]}، ${at + 1} من ${names.length}',
      excludeSemantics: true,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          for (final (index, name) in names.indexed)
            Expanded(
              child: Column(
                spacing: 5,
                children: [
                  _Mark(index: index, at: at, last: names.length - 1),
                  if (hasNames)
                    FittedBox(
                      fit: BoxFit.scaleDown,
                      child: Text(
                        name,
                        maxLines: 1,
                        style: Texts.small.copyWith(
                          color: index == at ? palette.ink : palette.muted,
                          fontWeight: index == at ? FontWeight.w700 : null,
                        ),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// معيّن خطوة، ونصف الخط على كل جانب منه
class _Mark extends StatelessWidget {
  const _Mark({required this.index, required this.at, required this.last});
  final int index;
  final int at;
  final int last;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final isNow = index == at;
    final isPast = index < at;
    Widget half({required bool isShown, required bool isWalked}) => Expanded(
      child: ColoredBox(
        color: !isShown ? Colors.transparent : (isWalked ? palette.link : palette.line),
        child: const SizedBox(height: 2.5),
      ),
    );
    return SizedBox(
      height: 22,
      child: Row(
        spacing: 4,
        children: [
          half(isShown: index > 0, isWalked: index <= at),
          Diamond(
            side: isNow ? 14 : 9,
            color: switch (null) {
              _ when isNow && index == last => palette.good,
              _ when isNow => Palette.gold,
              _ when isPast => palette.link,
              _ => Colors.transparent,
            },
            edge: isNow || isPast ? null : BorderSide(color: palette.controlLine, width: 1.6),
          ),
          half(isShown: index < last, isWalked: isPast),
        ],
      ),
    );
  }
}
