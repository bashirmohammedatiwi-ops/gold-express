import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/work_day.dart';
import 'fail_group.dart';
import 'record.dart';

/// ما حدث بالضبط، أو يوم موعده. الاختيار وحده لا يسجل
class FailReasonScreen extends ConsumerStatefulWidget {
  const FailReasonScreen(this.number, this.group, {super.key});
  final String number;
  final FailGroup group;

  @override
  ConsumerState<FailReasonScreen> createState() => _FailReasonScreenState();
}

class _FailReasonScreenState extends ConsumerState<FailReasonScreen> with Recording {
  FailChoice? _choice;
  String? _date;

  VoidCallback? _recorder(WorkStop stop) => switch ((_choice, _date)) {
    (final choice?, _) => () => record(
      stop,
      CourierResult.failAttempt,
      reason: choice.reason,
      note: choice.note,
    ),
    (_, final date?) => () => record(stop, CourierResult.postpone, postponedTo: date),
    _ => null,
  };

  @override
  Widget build(BuildContext context) => OfStop(
    widget.number,
    builder: (context, day, stop) => AppScreen(
      title: widget.group.title,
      subtitle: stop.name,
      onBack: () => context.go('/day/${stop.number}/fail'),
      footer: [AppButton('سجّلها، والتالي', onPressed: _recorder(stop))],
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 9,
          children: widget.group == FailGroup.date
              ? _dates(day.server.day, stop.stop.postponeUntil)
              : [
                  for (final choice in widget.group.choices)
                    ChoiceRow(
                      choice.label,
                      isChosen: choice == _choice,
                      onTap: () => setState(() => _choice = choice),
                    ),
                ],
        ),
        if (widget.group case FailGroup.noAnswer || FailGroup.address)
          AppButton(
            'اتصل مرة أخيرة',
            kind: ButtonKind.plain,
            icon: LucideIcons.phone,
            onPressed: () => launchUrl(Uri(scheme: 'tel', path: stop.stop.phone)),
          ),
      ],
    ),
  );

  List<Widget> _dates(String today, String? until) {
    if (until == null) {
      return const [Notice('انتهت أيام تأجيلها. اختر سبباً آخر، والمتابعة تتفق معه على موعد.')];
    }
    final tomorrow = addDays(today, 1);
    return [
      for (var date = tomorrow; date.compareTo(until) <= 0; date = addDays(date, 1))
        ChoiceRow(
          date == tomorrow ? 'غداً، ${formatWeekday(date)}' : formatWeekday(date),
          note: [
            if (date != tomorrow) formatDay(date),
            if (date == until) 'آخر موعد مسموح',
          ].join('، '),
          isChosen: date == _date,
          onTap: () => setState(() => _date = date),
        ),
    ];
  }
}
