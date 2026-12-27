import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'my_report.dart';

/// أين وصل بلاغه، بسطر
String reportStage(MyReport report) {
  final MyReport(:server, :refusal, :isUrgent) = report;
  if (refusal != null) return 'لم يُقبل البلاغ';
  if (server == null) return 'محفوظ في هاتفك، ويُرسل وحده عندما يعود الإنترنت';
  if (server.answer case final answer?) return 'رد ${server.answeredByName}: $answer';
  if (isUrgent) return 'وصل بلاغك إلى الفرع${server.hasLocation ? '، ومعه موقعك' : ''}';
  return server.caseId == null
      ? 'وصل بلاغك إلى المشرف، ويسألك عنها'
      : 'فُتحت القضية رقم ${server.caseId}';
}

/// ماذا يفعل بعده
String? _nextStep(MyReport report) {
  if (report.refusal case final why?) return '$why. اتصل بالفرع الآن.';
  if (!report.isUrgent) return 'البلاغ لا يعني أنك تتحمل المبلغ.';
  if (report.server == null) return 'لا تنتظره. اتصل بالفرع الآن.';
  return report.answer == null ? 'لا تكمل قائمتك حتى يكلمك أحدهم.' : null;
}

/// أين وصل بلاغه، وبماذا رد الفرع
class ReportStatus extends StatelessWidget {
  const ReportStatus(this.report, {super.key});
  final MyReport report;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 4,
      children: [
        Text(reportStage(report), style: Texts.strong),
        if (_nextStep(report) case final next?) Text(next),
      ],
    ),
  );
}

/// بلاغ في بطاقته، بلون ما صار فيه
class ReportCard extends StatelessWidget {
  const ReportCard(this.report, {super.key, this.isNamed = false});
  final MyReport report;

  /// خارج شاشة موضوعه يُكتب عمّ بلّغ
  final bool isNamed;

  @override
  Widget build(BuildContext context) => AppCard(
    tone: switch (report) {
      MyReport(refusal: final _?) => CardTone.bad,
      MyReport(server: null) || MyReport(isAwaited: true) => CardTone.waiting,
      _ => CardTone.good,
    },
    children: [
      if (isNamed) Text(report.kind.label, style: Texts.small),
      ReportStatus(report),
    ],
  );
}
