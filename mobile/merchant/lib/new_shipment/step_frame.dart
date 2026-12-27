import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// ما تشترك فيه خطوات «شحنة جديدة»: اسمها، وأين هو من الثلاث
class StepFrame extends StatelessWidget {
  const StepFrame({
    super.key,
    this.title = 'شحنة جديدة',
    this.subtitle,
    required this.at,
    this.isBlue = true,
    this.actions = const [],
    this.onBack,
    this.footer = const [],
    required this.children,
  });
  final String title;
  final String? subtitle;

  /// null: شاشة جانبية ليست من الثلاث
  final int? at;
  final bool isBlue;
  final List<Widget> actions;
  final VoidCallback? onBack;
  final List<Widget> footer;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: title,
    subtitle: subtitle,
    isBlue: isBlue,
    actions: actions,
    onBack: onBack,
    below: switch (at) {
      final at? => StepsLine(const ['الهاتف', 'الزبون', 'المبلغ'], at: at),
      null => null,
    },
    footer: footer,
    children: children,
  );
}
