import 'dart:io';

import 'package:courier/store/open_store.dart';
import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart' show Value;
import 'package:drift/native.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqlite3/sqlite3.dart';

import 'fake_server.dart';

ResultsCompanion delivered(String number, DateTime at) => ResultsCompanion.insert(
  requestId: '',
  courierId: courierId,
  number: number,
  result: CourierResult.deliver,
  at: at,
  knownAt: '2026-12-26T07:00:00.000Z',
  collected: const Value(50000),
);

void main() {
  final noon = DateTime(2026, 12, 26, 12);
  late PhoneStore store;
  setUp(() => store = PhoneStore(NativeDatabase.memory()));
  tearDown(() => store.close());

  Future<RecordedResult> only() async => (await store.watchResults(courierId).first).single;

  test('ملف الهاتف لا يُقرأ بغير مفتاحه، ولا يظهر فيه اسم', () async {
    final folder = Directory.systemTemp.createTempSync('phone-store');
    addTearDown(() => folder.deleteSync(recursive: true));
    final file = File('${folder.path}/store.sqlite');
    final locked = PhoneStore(NativeDatabase(file, setup: unlockWith('secret-key')));
    await locked.keepDay(courierId, day([stop('DX-1', 'Zahraa')]));
    await locked.close();
    expect(String.fromCharCodes(file.readAsBytesSync()), isNot(contains('Zahraa')));
    final stranger = sqlite3.open(file.path);
    addTearDown(stranger.close);
    expect(() => stranger.select('select * from days'), throwsA(isA<SqliteException>()));
    final again = PhoneStore(NativeDatabase(file, setup: unlockWith('secret-key')));
    addTearDown(again.close);
    expect((await again.watchDay(courierId).first)!.stops.single.recipientName, 'Zahraa');
  });

  test('قبل انتهاء المهلة تُتراجع ولا تُرسل، وبعدها العكس', () async {
    await store.record(delivered('DX-1', noon));
    final before = noon.add(const Duration(seconds: 9));
    final after = noon.add(const Duration(seconds: 10));
    expect(await store.toSend(courierId, before), isEmpty);
    expect(await store.undo(await only(), after), false);
    expect(await store.toSend(courierId, after), hasLength(1));
    expect(await store.undo(await only(), before), true);
    expect(await store.toSend(courierId, after), isEmpty);
  });

  test('ساعة رجعت إلى الوراء لا تحبس النتيجة', () async {
    await store.record(delivered('DX-1', noon));
    expect(await store.toSend(courierId, noon.subtract(const Duration(hours: 1))), hasLength(1));
  });

  test('الإرسال بترتيب التسجيل، ولا يسبق ما ينتظر', () async {
    await store.record(delivered('DX-1', noon));
    await store.record(delivered('DX-2', noon.add(const Duration(seconds: 5))));
    await store.record(delivered('DX-3', noon.add(const Duration(seconds: 6))));
    Future<List<String>> sentAt(int seconds) async => [
      for (final one in await store.toSend(courierId, noon.add(Duration(seconds: seconds))))
        one.number,
    ];
    expect(await sentAt(12), ['DX-1']);
    expect(await sentAt(20), ['DX-1', 'DX-2', 'DX-3']);
  });

  test('ما حُفظ يبقى حتى تصل قائمة بعده، والمرفوض حتى يسجل غيره', () async {
    await store.record(delivered('DX-1', noon));
    Future<void> answer(ResultOutcome outcome) async => store.keepAnswers([
      CourierResultAnswer(requestId: (await only()).requestId, outcome: outcome, message: null),
    ]);
    await answer(ResultOutcome.again);
    await store.keepDay(courierId, day([]));
    expect((await only()).outcome, ResultOutcome.again);
    await store.record(delivered('DX-1', noon));
    expect((await only()).outcome, null);
    await answer(ResultOutcome.saved);
    await store.keepDay(courierId, day([]));
    expect(await store.watchResults(courierId).first, isEmpty);
  });

  test('تحديث التطبيق وفيه ما لم يُرسل: يبقى كما سجله، ويقبل الحقول الجديدة', () async {
    final folder = Directory.systemTemp.createTempSync('phone-store');
    addTearDown(() => folder.deleteSync(recursive: true));
    final file = File('${folder.path}/store.sqlite');
    final fresh = PhoneStore(NativeDatabase(file));
    await fresh.record(delivered('DX-1', noon));
    await fresh.close();
    // كما كانت في النسخة الأولى
    final old = sqlite3.open(file.path);
    for (final column in const ['reason_id', 'reason_text', 'fee_paid']) {
      old.execute('alter table results drop column $column');
    }
    old
      ..execute('drop table lists')
      ..execute('pragma user_version = 1')
      ..close();
    final updated = PhoneStore(NativeDatabase(file));
    addTearDown(updated.close);
    final RecordedResult(:number, :collected) =
        (await updated.watchResults(courierId).first).single;
    expect((number, collected), ('DX-1', 50000));
    await updated.record(delivered('DX-2', noon).copyWith(feePaid: const Value(5000)));
    await updated.keepList(courierId, KeptList.reasons, const <Json>[]);
    expect((await updated.watchResults(courierId).first).last.feePaid, 5000);
  });

  test('الخروج يمسح الزبائن، ويبقي ما لم يصل السيرفر', () async {
    await store.keepAccount(courierId, me());
    await store.keepDay(courierId, day([stop('DX-1', 'زهراء')]));
    await store.record(delivered('DX-1', noon));
    await store.keepList(courierId, KeptList.team, {'main': null, 'members': <Json>[]});
    await store.signOut();
    expect(await store.watchList(courierId, KeptList.team).first, null);
    expect(await store.account(), null);
    expect(await store.watchDay(courierId).first, null);
    expect((await only()).number, 'DX-1');
  });
}
