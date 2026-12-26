import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'my_report.dart';

/// أين وصل بلاغه، وبماذا رد الفرع
class ReportStatus extends StatelessWidget {
  const ReportStatus(this.report, {super.key});
  final MyReport report;

  String get _title {
    final MyReport(:server, :refusal, :isUrgent) = report;
    if (refusal != null) return 'لم يُقبل البلاغ';
    if (server == null) return 'محفوظ في هاتفك، ويُرسل وحده عندما يعود الإنترنت';
    if (server.answer case final answer?) return 'رد ${server.answeredByName}: $answer';
    if (isUrgent) return 'وصل بلاغك إلى الفرع${server.hasLocation ? '، ومعه موقعك' : ''}';
    return server.caseId == null
        ? 'وصل بلاغك إلى المشرف، ويسألك عنها'
        : 'فُتحت القضية رقم ${server.caseId}';
  }

  String? get _note {
    if (report.refusal case final why?) return '$why. اتصل بالفرع الآن.';
    if (!report.isUrgent) return 'البلاغ لا يعني أنك تتحمل المبلغ.';
    if (report.server == null) return 'لا تنتظره. اتصل بالفرع الآن.';
    return report.answer == null ? 'لا تكمل قائمتك حتى يكلمك أحدهم.' : null;
  }

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 4,
      children: [
        Text(_title, style: Texts.strong),
        if (_note case final note?) Text(note),
      ],
    ),
  );
}
