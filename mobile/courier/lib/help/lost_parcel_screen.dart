import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import 'my_report.dart';
import 'report.dart';
import 'report_status.dart';
import 'which_stop.dart';

/// فقد شحنة في دربه. ما بلّغ عنه لا يُعرض ثانياً
class LostParcelScreen extends ConsumerWidget {
  const LostParcelScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider);
    final reports = [
      for (final report in day?.reports ?? const <MyReport>[])
        if (report.kind == CourierReportKind.lost) report,
    ];
    final reported = {for (final report in reports) report.number};
    return WhichStop(
      title: 'أي شحنة فقدت؟',
      stops: [
        for (final stop in day?.stops ?? const <WorkStop>[])
          if (!reported.contains(stop.number)) stop,
      ],
      confirm: 'أبلغ عنها',
      onBack: () => context.go('/help'),
      onSend: (number) => ref.read(reporterProvider).send(CourierReportKind.lost, number: number),
      above: [for (final report in reports) ReportCard(report)],
    );
  }
}
