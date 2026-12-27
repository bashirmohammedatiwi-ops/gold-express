import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';

/// يختار شحنة من التي معه، ثم يؤكد أنه لا يجدها فتُفتح قضيتها
class WhichStop extends StatefulWidget {
  const WhichStop({
    super.key,
    required this.title,
    required this.stops,
    required this.confirm,
    required this.onBack,
    required this.onSend,
    this.above = const [],
  });
  final String title;
  final List<WorkStop> stops;

  /// زر التأكيد، بلسانه
  final String confirm;
  final VoidCallback onBack;
  final Future<void> Function(String number) onSend;

  /// ما أبلغ عنه من قبل
  final List<Widget> above;

  @override
  State<WhichStop> createState() => _WhichStopState();
}

class _WhichStopState extends State<WhichStop> with Submitting {
  String? _chosen;

  Future<void> _send(String number) async {
    final isSent = await submit(() => widget.onSend(number));
    if (isSent && mounted) setState(() => _chosen = null);
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: widget.title,
    onBack: widget.onBack,
    footer: [
      ?failureNotice,
      if (widget.stops.isNotEmpty)
        AppButton(
          widget.confirm,
          kind: ButtonKind.danger,
          isBusy: isBusy,
          onPressed: switch (_chosen) {
            final number? => () => _send(number),
            null => null,
          },
        ),
    ],
    children: [
      ...widget.above,
      if (widget.stops.isEmpty)
        const Text('لا شحنات معك الآن.')
      else ...[
        for (final stop in widget.stops)
          ChoiceRow(
            stop.name,
            note: [stop.area, if (stop.amount > 0) formatNumber(stop.amount)].join('، '),
            isChosen: stop.number == _chosen,
            onTap: () => setState(() => _chosen = stop.number),
          ),
        const Notice('ابحث في المركبة أولاً. تُفتح لها قضية بحث باسمك ويعرف بها المشرف.'),
      ],
    ],
  );
}
