import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'record.dart';

/// ما ليس تسليماً عادياً ولا «لم تُسلَّم»
class DifferentScreen extends StatelessWidget {
  const DifferentScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context) => OfStop(
    number,
    builder: (context, day, stop) => AppScreen(
      title: 'شيء مختلف',
      subtitle: stop.name,
      onBack: () => context.go('/day/$number'),
      startsWithCard: false,
      children: [
        const Text('ماذا حدث عند الزبون؟', style: Texts.title),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: BigChoice(
                AmountKind.partial.label,
                icon: LucideIcons.scissors,
                isChosen: false,
                onTap: () => context.go('/day/$number/partial'),
              ),
            ),
            Expanded(
              child: BigChoice(
                'يريد سعراً آخر',
                icon: LucideIcons.badgePercent,
                isChosen: false,
                onTap: () => context.go('/day/$number/amount'),
              ),
            ),
          ],
        ),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: BigChoice(
                AmountKind.swap.label,
                icon: LucideIcons.repeat,
                isChosen: false,
                onTap: () => context.go('/day/$number/swap'),
              ),
            ),
            Expanded(
              child: BigChoice(
                'تالفة أو ناقصة',
                icon: LucideIcons.packageX,
                isChosen: false,
                onTap: () => context.go('/day/$number/flaw'),
              ),
            ),
          ],
        ),
      ],
    ),
  );
}
