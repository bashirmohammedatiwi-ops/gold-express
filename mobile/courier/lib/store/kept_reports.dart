import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart';

import 'phone_store.dart';

/// ما بلّغ عنه ولو بلا إنترنت. يُرسل وحده، ثم يُرسل موقعه إذا عُرف بعده
@DataClassName('KeptReport')
class Reports extends Table {
  TextColumn get requestId => text()();
  TextColumn get courierId => text()();
  TextColumn get kind => textEnum<CourierReportKind>()();
  DateTimeColumn get at => dateTime()();
  TextColumn get number => text().nullable()();
  IntColumn get amount => integer().nullable()();
  TextColumn get place => text().nullable()();
  RealColumn get lat => real().nullable()();
  RealColumn get lng => real().nullable()();
  BoolColumn get isSent => boolean().withDefault(const Constant(false))();

  /// لماذا لم يقبله السيرفر
  TextColumn get refusal => text().nullable()();

  @override
  Set<Column> get primaryKey => {requestId};
}

/// يبقى بعد إرساله حتى يلحقه موقعه، ثم تكفي نسخة السيرفر
const _keptFor = Duration(days: 1);

extension ReportStore on PhoneStore {
  Future<void> keepReport(ReportsCompanion report) => transaction(() async {
    final old = report.at.value.subtract(_keptFor);
    await (delete(reports)..where((one) => one.isSent & one.at.isSmallerThanValue(old))).go();
    await into(reports).insert(report);
  });

  Future<void> locateReport(String requestId, {required double lat, required double lng}) =>
      _change(
        requestId,
        ReportsCompanion(lat: Value(lat), lng: Value(lng), isSent: const Value(false)),
      );

  /// إذا وصل موقعه أثناء إرساله يبقى ليُرسل مرة ثانية
  Future<void> reportSent(KeptReport report) =>
      (update(reports)..where(
            (one) =>
                one.requestId.equals(report.requestId) &
                (report.lat == null ? one.lat.isNull() : one.lat.isNotNull()),
          ))
          .write(const ReportsCompanion(isSent: Value(true)));

  Future<void> refuseReport(String requestId, String why) =>
      _change(requestId, ReportsCompanion(refusal: Value(why)));

  Future<void> _change(String requestId, ReportsCompanion values) =>
      (update(reports)..where((one) => one.requestId.equals(requestId))).write(values);

  Stream<List<KeptReport>> watchReports(String courierId) =>
      (select(reports)
            ..where((one) => one.courierId.equals(courierId))
            ..orderBy([(one) => OrderingTerm.desc(one.at)]))
          .watch();

  Future<List<KeptReport>> reportsToSend(String courierId) =>
      (select(reports)
            ..where(
              (one) => one.courierId.equals(courierId) & one.isSent.not() & one.refusal.isNull(),
            )
            ..orderBy([(one) => OrderingTerm(expression: one.at)]))
          .get();
}
