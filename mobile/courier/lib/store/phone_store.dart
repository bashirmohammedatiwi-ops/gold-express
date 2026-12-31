import 'dart:convert';

import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../location.dart';
import 'heard_approvals.dart';
import 'kept_reports.dart';
import 'open_store.dart';

part 'phone_store.g.dart';

/// بعد الضغط يستطيع التراجع هذه المدة. لا يُرسل شيء قبلها
const undoTime = Duration(seconds: 10);

/// من دخل، ليُفتح التطبيق بلا إنترنت. سطر واحد
class Accounts extends Table {
  TextColumn get id => text()();
  TextColumn get content => text()();

  @override
  Set<Column> get primaryKey => {id};
}

/// آخر قائمة وصلت من السيرفر، كما وصلت
class Days extends Table {
  TextColumn get courierId => text()();
  TextColumn get content => text()();

  @override
  Set<Column> get primaryKey => {courierId};
}

/// ما سجله المندوب، بترتيب الضغط. يبقى حتى يصل السيرفر، ولو خرج أو أُغلق التطبيق
@DataClassName('RecordedResult')
class Results extends Table {
  IntColumn get id => integer().autoIncrement()();
  TextColumn get requestId => text().unique()();
  TextColumn get courierId => text()();
  TextColumn get number => text()();
  TextColumn get recipientName => text().nullable()();
  TextColumn get result => textEnum<CourierResult>()();
  DateTimeColumn get at => dateTime()();

  /// ساعة القائمة التي كان يراها
  TextColumn get knownAt => text()();
  IntColumn get collected => integer().nullable()();

  /// الرمز الذي سمعه إذا قبض ما وافق عليه التاجر وهو بلا إنترنت
  TextColumn get approvalCode => text().nullable()();
  TextColumn get reason => textEnum<FailureReason>().nullable()();

  /// ما اختاره من أسباب الإدارة، ونصه كما قرأه. أُضيفا في النسخة الثانية
  IntColumn get reasonId => integer().nullable()();
  TextColumn get reasonText => text().nullable()();

  /// ما دفعه من أجرة التوصيل من رفضها
  IntColumn get feePaid => integer().nullable()();
  TextColumn get postponedTo => text().nullable()();
  TextColumn get note => text().nullable()();

  /// أين كان عندما سجلها. يلحقها بلحظات، وقد لا يُعرف
  RealColumn get lat => real().nullable()();
  RealColumn get lng => real().nullable()();

  /// جواب السيرفر، أو null إذا لم تصله بعد
  TextColumn get outcome => textEnum<ResultOutcome>().nullable()();
  TextColumn get message => text().nullable()();
}

/// ما صوّره عند الزبون. النتيجة تُرسل قبلها، والملف بعدها عندما يسمح الاتصال
@DataClassName('KeptPhoto')
class Photos extends Table {
  TextColumn get id => text()();
  TextColumn get courierId => text()();
  TextColumn get number => text()();

  /// النتيجة التي صُورت معها
  TextColumn get requestId => text()();
  BlobColumn get content => blob()();
  DateTimeColumn get takenAt => dateTime()();

  /// وصلت نتيجتها السيرفر، فتُرفع
  BoolColumn get isDue => boolean().withDefault(const Constant(false))();

  /// لماذا لم يقبلها السيرفر. تبقى هنا حتى يعرف صاحبها
  TextColumn get refusal => text().nullable()();

  @override
  Set<Column> get primaryKey => {id};
}

/// ما يحمله من السيرفر غير قائمة يومه، ليعمل بلا إنترنت
enum KeptList { reasons, team }

/// آخر ما وصل من كل واحدة، كما وصلت
@DataClassName('KeptContent')
class Lists extends Table {
  TextColumn get courierId => text()();
  TextColumn get name => textEnum<KeptList>()();
  TextColumn get content => text()();

  @override
  Set<Column> get primaryKey => {courierId, name};
}

/// كل ما يحمله الهاتف. النتيجة تُحفظ هنا أولاً، فلا تضيع مهما حدث للاتصال
@DriftDatabase(tables: [Accounts, Days, Results, Photos, Reports, Approvals, Lists])
class PhoneStore extends _$PhoneStore {
  PhoneStore([QueryExecutor? opened]) : super(opened ?? openPhoneStore());

  @override
  int get schemaVersion => 2;

  /// التحديث يصل وفي الهاتف نتائج لم تُرسل، فتبقى كما هي
  @override
  MigrationStrategy get migration => MigrationStrategy(
    onUpgrade: (made, from, to) async {
      if (from >= 2) return;
      await made.createTable(lists);
      for (final added in [results.reasonId, results.reasonText, results.feePaid]) {
        await made.addColumn(results, added);
      }
    },
  );

  Future<StaffMe?> account() async {
    final saved = await select(accounts).getSingleOrNull();
    return saved == null ? null : StaffMe.fromJson(jsonDecode(saved.content) as Json);
  }

  Future<void> keepAccount(String id, Json content) => transaction(() async {
    await delete(accounts).go();
    await into(accounts).insert(AccountsCompanion.insert(id: id, content: jsonEncode(content)));
  });

  /// بيانات الزبائن تُمسح مع الخروج. ما لم يصل من النتائج يبقى حتى يدخل صاحبها من جديد
  Future<void> signOut() => transaction(() async {
    await delete(accounts).go();
    await delete(days).go();
    await delete(approvals).go();
    await delete(lists).go();
  });

  Stream<Object?> watchList(String courierId, KeptList name) =>
      (select(lists)..where((one) => one.courierId.equals(courierId) & one.name.equalsValue(name)))
          .watchSingleOrNull()
          .map((saved) => saved == null ? null : jsonDecode(saved.content));

  Future<void> keepList(String courierId, KeptList name, Object content) => into(lists)
      .insertOnConflictUpdate(
        ListsCompanion.insert(courierId: courierId, name: name, content: jsonEncode(content)),
      );

  Stream<CourierDay?> watchDay(String courierId) =>
      (select(days)..where((day) => day.courierId.equals(courierId))).watchSingleOrNull().map(
        (saved) => saved == null ? null : CourierDay.fromJson(jsonDecode(saved.content) as Json),
      );

  /// القائمة الجديدة فيها كل ما قبله السيرفر قبلها، فلا يبقى له مكان هنا
  Future<void> keepDay(String courierId, Json content) => transaction(() async {
    await into(days).insertOnConflictUpdate(
      DaysCompanion.insert(courierId: courierId, content: jsonEncode(content)),
    );
    await (delete(approvals)..where((one) => one.courierId.equals(courierId))).go();
    await (delete(results)..where(
          (one) => one.courierId.equals(courierId) & one.outcome.equalsValue(ResultOutcome.saved),
        ))
        .go();
  });

  Stream<List<RecordedResult>> watchResults(String courierId) =>
      (select(results)
            ..where((one) => one.courierId.equals(courierId))
            ..orderBy([(one) => OrderingTerm(expression: one.id)]))
          .watch();

  /// يسجلها مكان ما رُفض منها قبلها، ويعيد رقمها
  Future<String> record(ResultsCompanion result, {List<TakenPhoto> photos = const []}) =>
      transaction(() async {
        await (delete(results)..where(
              (one) =>
                  one.courierId.equalsNullable(result.courierId.value) &
                  one.number.equalsNullable(result.number.value) &
                  one.outcome.equalsValue(ResultOutcome.again),
            ))
            .go();
        final requestId = const Uuid().v4();
        await into(results).insert(result.copyWith(requestId: Value(requestId)));
        for (final photo in photos) {
          await into(this.photos).insert(
            PhotosCompanion.insert(
              id: const Uuid().v4(),
              courierId: result.courierId.value,
              number: result.number.value,
              requestId: requestId,
              content: photo.bytes,
              takenAt: photo.takenAt ?? result.at.value,
            ),
          );
        }
        return requestId;
      });

  Future<void> locateResult(String requestId, Place place) =>
      (update(results)..where((one) => one.requestId.equals(requestId))).write(
        ResultsCompanion(lat: Value(place.lat), lng: Value(place.lng)),
      );

  /// صورة عرف السيرفر رقمها ولا نتيجة معها، فتُرفع الآن
  Future<void> keepPhoto(String courierId, String number, String id, TakenPhoto photo) =>
      into(photos).insert(
        PhotosCompanion.insert(
          id: id,
          courierId: courierId,
          number: number,
          requestId: id,
          content: photo.bytes,
          takenAt: photo.takenAt ?? clock.now(),
          isDue: const Value(true),
        ),
      );

  /// false إذا انتهت مهلتها
  Future<bool> undo(RecordedResult result, DateTime now) async {
    if (!result.mayUndo(now)) return false;
    return transaction(() async {
      final removed = await (delete(
        results,
      )..where((one) => one.id.equals(result.id) & one.outcome.isNull())).go();
      if (removed > 0) await _dropPhotosOf(result.requestId);
      return removed > 0;
    });
  }

  Future<void> _dropPhotosOf(String requestId) =>
      (delete(photos)..where((photo) => photo.requestId.equals(requestId))).go();

  /// ما انتهت مهلة تراجعه ولم يصل السيرفر، الأقدم أولاً
  Future<List<RecordedResult>> toSend(String courierId, DateTime now) async {
    final waiting =
        await (select(results)
              ..where((one) => one.courierId.equals(courierId) & one.outcome.isNull())
              ..orderBy([(one) => OrderingTerm(expression: one.id)]))
            .get();
    return waiting.takeWhile((one) => !one.mayUndo(now)).take(resultsAtOnce).toList();
  }

  Future<void> keepAnswers(List<CourierResultAnswer> answers) => transaction(() async {
    for (final CourierResultAnswer(:requestId, :outcome, :message) in answers) {
      await (update(results)..where((one) => one.requestId.equals(requestId))).write(
        ResultsCompanion(outcome: Value(outcome), message: Value(message)),
      );
      // ما يسجله من جديد يصوّره من جديد
      if (outcome == ResultOutcome.again) await _dropPhotosOf(requestId);
      await (update(photos)..where((photo) => photo.requestId.equals(requestId))).write(
        const PhotosCompanion(isDue: Value(true)),
      );
    }
  });

  /// أرقام صور كل نتيجة، تُرسل معها قبل ملفاتها
  Future<Map<String, List<String>>> photosOf(Iterable<RecordedResult> sent) async {
    final id = photos.id;
    final request = photos.requestId;
    final rows =
        await (selectOnly(photos)
              ..addColumns([id, request])
              ..where(photos.requestId.isIn([for (final one in sent) one.requestId])))
            .get();
    final found = <String, List<String>>{};
    for (final row in rows) {
      (found[row.read<String>(request)!] ??= []).add(row.read(id)!);
    }
    return found;
  }

  /// التالية وحدها، فلا تُحمل كلها في الذاكرة معاً
  Future<KeptPhoto?> photoToSend(String courierId) =>
      (select(photos)
            ..where(
              (photo) => photo.courierId.equals(courierId) & photo.isDue & photo.refusal.isNull(),
            )
            ..orderBy([(photo) => OrderingTerm(expression: photo.takenAt)])
            ..limit(1))
          .getSingleOrNull();

  Future<void> refusePhoto(String id, String why) => (update(
    photos,
  )..where((photo) => photo.id.equals(id))).write(PhotosCompanion(refusal: Value(why)));

  Stream<List<KeptPhoto>> watchRefusedPhotos(String courierId) =>
      (select(photos)
            ..where((photo) => photo.courierId.equals(courierId) & photo.refusal.isNotNull())
            ..orderBy([(photo) => OrderingTerm(expression: photo.takenAt)]))
          .watch();

  Future<void> forgetPhoto(String id) =>
      (delete(photos)..where((photo) => photo.id.equals(id))).go();

  /// قرأ صاحبها ما قيل عنها
  Future<void> dismiss(RecordedResult result) =>
      (delete(results)..where((one) => one.id.equals(result.id) & one.outcome.isNotNull())).go();
}

extension Undo on RecordedResult {
  DateTime get releasedAt => at.add(undoTime);

  /// ساعة الهاتف قد ترجع إلى الوراء، فلا تبقى معلقة إلى أن تلحق
  bool mayUndo(DateTime now) =>
      outcome == null && now.isBefore(releasedAt) && !now.isBefore(at.subtract(undoTime));
}

final storeProvider = Provider<PhoneStore>((ref) {
  final store = PhoneStore();
  ref.onDispose(store.close);
  return store;
});
