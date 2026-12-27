import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'count.dart';

/// شحنات مُسحت ووقفت خارج العدد: ما المطلوب منه، أو ممن ننتظر الجواب
class AsideRows extends StatelessWidget {
  const AsideRows(this.checks, {super.key, required this.onOpen});
  final List<PickupCheck> checks;
  final ValueChanged<PickupCheck> onOpen;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final check in checks)
      Semantics(
        liveRegion: true,
        child: LineRow(
          mark: DiamondIcon(
            check.needsPhoto ? LucideIcons.camera : LucideIcons.hourglass,
            tone: check.isOpen ? Tone.warn : Tone.bad,
          ),
          title: check.name,
          note: _state(check),
          onTap: check.isOpen ? () => onOpen(check) : null,
        ),
      ),
  ]);

  static String _state(PickupCheck check) => switch (check) {
    PickupCheck(answer: PickupCheckAnswer.refused) => 'لم يوافق المدير. اتركها عند التاجر',
    PickupCheck(needsPhoto: true) => 'قيمتها ${formatNumber(check.value!)}. صوّرها واختمها',
    PickupCheck(kind: PickupCheckKind.value) => 'ننتظر موافقة المدير. لا تأخذها قبلها',
    PickupCheck(answer: PickupCheckAnswer.repacks) =>
      'التاجر يعيد تغليفها. امسحها من جديد عندما تعود',
    _ => 'خارج العدد حتى يجيب التاجر عن تغليفها',
  };
}
