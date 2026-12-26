import 'package:dahab_kit/dahab_kit.dart';

import '../store/phone_store.dart';

/// بلاغ كما يراه صاحبه: ما في السيرفر، أو ما ينتظر الإرسال في هاتفه
class MyReport {
  const MyReport._(this.kind, this.number, this.server, this.kept);
  MyReport.server(OwnReport report) : this._(report.kind, report.number, report, null);
  MyReport.kept(KeptReport report) : this._(report.kind, report.number, null, report);

  final CourierReportKind kind;
  final String? number;
  final OwnReport? server;
  final KeptReport? kept;

  bool get isUrgent => isUrgentReport(kind);
  bool get isAwaited => isUrgent && answer == null && refusal == null;
  String? get answer => server?.answer;
  String? get refusal => kept?.refusal;
}

/// واقف ينتظر من يكلمه
bool isUrgentReport(CourierReportKind kind) =>
    kind == CourierReportKind.danger || kind == CourierReportKind.vehicle;

/// ما وصل السيرفر تكفي نسخته، والأحدث أولاً
List<MyReport> reportsOf(CourierDay day, List<KeptReport> kept) {
  final known = {for (final report in day.reports) report.requestId};
  return [
    for (final report in kept)
      if (!known.contains(report.requestId)) MyReport.kept(report),
    for (final report in day.reports) MyReport.server(report),
  ];
}
