import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';

/// يختار شحنة من التي معه، ويعود رقمها
class WhichStop extends StatelessWidget {
  const WhichStop(this.stops, {super.key});
  final List<WorkStop> stops;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      const Text('تُفتح لها قضية بحث باسمك. ابحث في المركبة أولاً.'),
      for (final stop in stops)
        AppButton(
          [stop.name, stop.area].join('، '),
          kind: ButtonKind.plain,
          onPressed: () => Navigator.of(context).pop(stop.number),
        ),
    ],
  );
}
