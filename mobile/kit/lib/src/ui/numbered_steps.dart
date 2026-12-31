import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'theme.dart';

enum StepMark { done, now, later }

/// خطوة برقمها. [children] ما يُعمل فيها، تحت اسمها مباشرة
class NumberedStep {
  const NumberedStep(this.title, {required this.state, this.note, this.children = const []});
  final String title;
  final String? note;
  final StepMark state;
  final List<Widget> children;
}

/// خطوات عمل واحد بترتيبها، من فوق إلى تحت: ما انتهى بعلامة صح، وما يُعمل الآن ذهبي
class NumberedSteps extends StatelessWidget {
  const NumberedSteps(this.steps, {super.key});
  final List<NumberedStep> steps;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      for (final (index, step) in steps.indexed)
        _Row(step, number: index + 1, isLast: index == steps.length - 1),
    ],
  );
}

class _Row extends StatelessWidget {
  const _Row(this.step, {required this.number, required this.isLast});
  final NumberedStep step;
  final int number;
  final bool isLast;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final (fill, ink, edge) = switch (step.state) {
      StepMark.done => (palette.goodWash, palette.good, palette.good),
      StepMark.now => (Palette.gold, Palette.onGold, Palette.gold),
      StepMark.later => (palette.panel, palette.muted, palette.controlLine),
    };
    const size = 32.0;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          Column(
            children: [
              Container(
                width: size,
                height: size,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: fill,
                  border: Border.all(color: edge, width: 1.6),
                ),
                child: step.state == StepMark.done
                    ? Icon(LucideIcons.check, size: 18, color: ink, semanticLabel: 'تم')
                    : Text(
                        '$number',
                        textScaler: TextScaler.noScaling,
                        style: Texts.strong.copyWith(color: ink, fontSize: 16, height: 1.2),
                      ),
              ),
              if (!isLast)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 4),
                    child: ColoredBox(
                      color: step.state == StepMark.done ? palette.good : palette.line,
                      child: const SizedBox(width: 2),
                    ),
                  ),
                ),
            ],
          ),
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(top: 3, bottom: isLast ? 0 : 18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 8,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(step.title, style: Texts.strong),
                      if (step.note case final note?)
                        Text(note, style: Texts.small.copyWith(color: palette.muted)),
                    ],
                  ),
                  ...step.children,
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
