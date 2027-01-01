import 'dart:async';
import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';
import 'writing.dart';

const _phone = FlutterSecureStorage();
Object? noConnection(Json _) => throw http.ClientException('no network');

/// كل ما يقرؤه ويكتبه بلا إنترنت
class Offline extends FakeServer {
  Offline([Map<String, Answer> over = const {}])
    : super({
        for (final call in ['GET /me', 'GET /presets', 'POST /shipments', ...firstReads.keys])
          call: noConnection,
        ...over,
      });
}

Map<String, Answer> online({Json Function()? who}) => {
  'GET /me': (_) => (who ?? me)(),
  'GET /shipment-counts': (_) => {...shipmentCounts(), 'yours': 14, 'unprinted': 6, 'courier': 31},
  'GET /goods': (_) => [
    {'id': 5, 'name': 'عباءة كريب', 'price': 45000, 'isActive': true},
  ],
  'GET /fees': (_) => {
    'storeId': 1,
    'groups': [
      {
        'fee': 4500,
        'areaIds': [11, 12],
      },
    ],
  },
};

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 2000)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> wait(WidgetTester tester, [Duration time = const Duration(seconds: 21)]) async {
    await tester.pump(time);
    await tester.pumpAndSettle();
  }

  /// ما كُتب في الهاتف عن حسابه، لا الطلبات التي تنتظر
  Future<Map<String, String>> kept() async => {
    for (final MapEntry(:key, :value) in (await _phone.readAll()).entries)
      if (key.startsWith('kept_') && key != 'kept_shipments') key: value,
  };

  /// يقدّم ما في الهاتف إلى الماضي
  Future<void> age(Duration by) async {
    for (final MapEntry(:key, :value) in (await kept()).entries) {
      final json = jsonDecode(value) as Json;
      final at = DateTime.parse(json['readAt'] as String).subtract(by);
      await _phone.write(key: key, value: jsonEncode({...json, 'readAt': at.toIso8601String()}));
    }
  }

  testWidgets('يفتحه بلا إنترنت: أعداده القديمة بوقتها، ولا تُفتح، ولا مال يُعرض', (tester) async {
    await open(tester, FakeServer(online()));
    expect(find.text('2,150,000'), findsOneWidget);
    await age(const Duration(days: 1));
    await open(tester, Offline());
    expect(find.text('أزياء ليان'), findsOneWidget);
    expect(find.textContaining('أعداد قديمة، من أمس'), findsOneWidget);
    expect(find.text('14'), findsOneWidget);
    expect(find.text('31'), findsOneWidget);
    expect(find.text('وصل أمس'), findsOneWidget);
    expect(find.textContaining('بلا ملصق: 6'), findsOneWidget);
    expect(find.textContaining('لا إنترنت الآن. اكتب طلباتك'), findsOneWidget);
    expect(find.text('2,150,000'), findsNothing);
    expect(find.text('حاول مرة ثانية'), findsNothing);
    final saved = (await kept()).values.join();
    for (final secret in ['2150000', '07705550121', 'مريم حسن', '260000001']) {
      expect(saved, isNot(contains(secret)), reason: secret);
    }
  });

  testWidgets('يكتب طلباً بلا إنترنت بمناطقه وبضاعته وأجرته، ويُرسل مرة واحدة حين يرجع', (
    tester,
  ) async {
    await open(
      tester,
      FakeServer(
        online(
          who: () => me(job: 'order_entry', powers: ['fee.read']),
        ),
      ),
    );
    final sent = <Json>[];
    var isBack = false;
    Answer later(Answer answer) =>
        (body) => isBack ? answer(body) : throw http.ClientException('no network');
    final server = Offline({
      'GET /me': later((_) => me(job: 'order_entry', powers: ['fee.read'])),
      'POST /shipments': later((body) {
        sent.add(body);
        return shipmentFile();
      }),
    });
    await open(tester, server);
    expect(find.textContaining('المناطق والبضاعة كما كانت اليوم'), findsOneWidget);
    await writeOrder(tester);
    expect(find.textContaining('40,500'), findsOneWidget);
    expect(find.textContaining('الأجرة كما عرفناها اليوم'), findsOneWidget);
    await press(tester, 'اختر من بضاعتك');
    expect(find.text('عباءة كريب'), findsWidgets);
    await tester.tapAt(const Offset(200, 20));
    await tester.pumpAndSettle();
    await press(tester, 'احفظ الطلب');
    expect(server.allTo('POST /shipments'), isEmpty, reason: 'لا نعرف بعد من هو عند السيرفر');
    isBack = true;
    await wait(tester);
    await wait(tester);
    expect([for (final one in sent) one['recipientName']], ['مريم حسن']);
  });

  testWidgets('رجع الإنترنت وهو في الرئيسية: الأعداد الجديدة وما ينتظر جوابه بلا ضغطة', (
    tester,
  ) async {
    await open(tester, FakeServer(online()));
    var isBack = false;
    await open(
      tester,
      FakeServer({
        for (final MapEntry(:key, :value) in {
          ...firstReads,
          'GET /me': (Json _) => me(),
          'GET /amounts': (Json _) => [amountAsk()],
        }.entries)
          key: (body) => isBack ? value(body) : throw http.ClientException('no network'),
      }),
    );
    expect(find.text('وافق'), findsNothing);
    isBack = true;
    await press(tester, 'حاول الآن');
    expect(find.text('وافق'), findsOneWidget);
    expect(find.textContaining('أعداد قديمة'), findsNothing);
    expect(find.textContaining('لا إنترنت'), findsNothing);
  });

  testWidgets('السيرفر بطيء لا مقطوع: يُفتح من الهاتف، ولا يُقال لا إنترنت قبل أن نعرف', (
    tester,
  ) async {
    await open(tester, FakeServer(online()));
    final answer = Completer<void>();
    final slow = FakeServer(online())
      ..hold['GET /me'] = answer.future
      ..hold['GET /shipment-counts'] = answer.future;
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(slow.app);
    await tester.pump(const Duration(seconds: 1));
    await tester.pump();
    expect(find.textContaining('ونحدّثها الآن'), findsOneWidget);
    expect(find.textContaining('لا إنترنت'), findsNothing);
    await tester.pump(const Duration(seconds: 4));
    await tester.pump();
    expect(find.textContaining('لا إنترنت'), findsOneWidget);
    answer.complete();
    await tester.pumpAndSettle();
    expect(find.textContaining('لا إنترنت'), findsNothing);
  });

  testWidgets('خرج: لا يبقى في الهاتف شيء، ولا يُفتح بعدها بلا إنترنت', (tester) async {
    var isIn = true;
    await open(
      tester,
      FakeServer({
        ...online(),
        'GET /me': (_) => isIn ? me() : const Refusal(401, 'unauthenticated', 'انتهت الجلسة'),
        'POST /auth/logout': (_) {
          isIn = false;
          return {'ok': true};
        },
      }),
    );
    expect((await kept()).keys, containsAll(['kept_account', 'kept_areas', 'kept_counts']));
    await press(tester, 'المزيد');
    await press(tester, 'بيانات حسابك');
    await press(tester, 'خروج');
    expect(await kept(), isEmpty);
    await open(tester, Offline());
    expect(find.text('أزياء ليان'), findsNothing);
  });

  for (final (why, answer) in [
    ('أنهى جلسته', const Refusal(401, 'unauthenticated', 'انتهت الجلسة')),
    ('أوقفه صاحب الحساب', {...me(), 'places': <Json>[], 'current': null}),
  ]) {
    testWidgets('السيرفر $why وهاتفه كان بلا إنترنت: يُحذف ما فيه مع أول جواب', (tester) async {
      await open(tester, FakeServer(online()));
      await open(tester, Offline());
      expect(find.text('أزياء ليان'), findsOneWidget);
      await open(tester, FakeServer({'GET /me': (_) => answer}));
      expect(await kept(), isEmpty);
      await open(tester, Offline());
      expect(find.text('أزياء ليان'), findsNothing);
      expect(find.text('حاول مرة ثانية'), findsOneWidget);
    });
  }

  testWidgets('توقف وهو يعمل: أول رد يقول ذلك يحذف ما في الهاتف', (tester) async {
    await open(tester, FakeServer(online()));
    const ended = Refusal(401, 'unauthenticated', 'انتهت الجلسة');
    final server = FakeServer(online());
    await open(tester, server);
    server.answers['GET /me'] = (_) => ended;
    server.answers['GET /shipments'] = (_) => ended;
    await press(tester, 'الطلبات');
    await wait(tester, const Duration(minutes: 1, seconds: 1));
    expect(await kept(), isEmpty);
  });

  testWidgets('دخل غيره، أو نقصت صلاحياته: قوائم من قبله لا تبقى له', (tester) async {
    Json other({int id = 2, List<String> powers = const []}) {
      final who = me(job: 'order_entry', powers: powers);
      return {
        ...who,
        'current': {...who['current'] as Json, 'memberId': id},
      };
    }

    await open(tester, FakeServer(online()));
    expect((await kept()).keys, contains('kept_fees'));
    for (final who in [() => other(id: 1), other]) {
      await open(tester, FakeServer({...online(who: who), 'GET /goods': noConnection}));
      expect((await kept()).keys, isNot(contains('kept_fees')));
      expect((await kept()).keys, isNot(contains('kept_goods')));
      await open(tester, Offline());
      expect(find.textContaining('عباءة كريب'), findsNothing);
    }
  });

  testWidgets('قديم أكثر من شهر أو لا يُقرأ: يُترك ويُحذف، ولا يتعطل التطبيق', (tester) async {
    await open(tester, FakeServer(online()));
    for (final broken in ['ليس JSON', '{"content":5}', '[]']) {
      await _phone.write(key: 'kept_counts', value: broken);
      await _phone.write(key: 'kept_areas', value: broken);
      await open(tester, Offline());
      expect(find.text('أزياء ليان'), findsOneWidget, reason: broken);
      expect(find.textContaining('أعداد قديمة'), findsNothing);
      expect((await kept()).keys, isNot(contains('kept_counts')));
    }
    await age(const Duration(days: 31));
    await open(tester, Offline());
    expect(find.text('أزياء ليان'), findsNothing);
    expect(await kept(), isEmpty);
    await _phone.write(key: 'kept_account', value: '{"content":{"places":7}}');
    await open(tester, FakeServer(online()));
    expect(find.text('أزياء ليان'), findsOneWidget);
  });

  testWidgets('الأجور تُقرأ مرة في اليوم، لا مع كل فتح', (tester) async {
    final first = FakeServer(online());
    await open(tester, first);
    final asked = first.allTo('GET /fees').length;
    expect(asked, 2, reason: 'متجران');
    final second = FakeServer(online());
    await open(tester, second);
    expect(second.allTo('GET /fees'), isEmpty);
    await age(const Duration(days: 1, minutes: 1));
    final third = FakeServer(online());
    await open(tester, third);
    expect(third.allTo('GET /fees'), hasLength(asked));
  });
}
