import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/stop_rows.dart';
import 'choice_tiles.dart';
import 'record.dart';

/// ما ليس تسليماً عادياً ولا «لم تُسلَّم»
class DifferentScreen extends StatelessWidget {
  const DifferentScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context) {
    ChoiceTile tile(
      String label,
      String note,
      String path, {
      required IconData icon,
      Tone tone = Tone.neutral,
    }) => ChoiceTile(
      label,
      note: note,
      icon: icon,
      tone: tone,
      onTap: () => context.go('/day/$number/$path'),
    );
    return OfStop(
      number,
      builder: (context, day, stop) => AppScreen(
        title: 'ماذا حدث عند الزبون؟',
        subtitle: '${stop.name}، ${moneyText(stop.amount)}',
        onBack: () => context.go('/day/$number'),
        fills: true,
        children: choiceTiles([
          tile(
            AmountKind.partial.label,
            'ويعيد الباقي',
            AmountKind.partial.code,
            icon: LucideIcons.scissors,
          ),
          tile('يريد سعراً آخر', 'نسأل التاجر', 'amount', icon: LucideIcons.badgePercent),
          tile(
            AmountKind.swap.label,
            'يعطيك قطعة بدلها',
            AmountKind.swap.code,
            icon: LucideIcons.repeat,
          ),
          tile(
            'تالفة أو ناقصة',
            'لا تأخذ المبلغ',
            'flaw',
            icon: LucideIcons.packageX,
            tone: Tone.bad,
          ),
        ]),
      ),
    );
  }
}
