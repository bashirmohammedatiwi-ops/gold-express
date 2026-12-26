import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

Json apiKey({int id = 5, String mode = 'test', Json over = const {}}) => {
  'id': id,
  'name': 'متجر الموقع',
  'mode': mode,
  'work': 'store',
  'powers': ['fee.read'],
  'stores': null,
  'addresses': <String>[],
  'tail': 'x7Qa',
  'createdAt': '2026-12-26T07:00:00Z',
  'lastUsedAt': null,
  'oldWorksUntil': null,
  'pausedAt': null,
  'webhook': null,
  'isPartner': false,
  'takesMoney': false,
  ...over,
};

Json webhook({String state = 'works', Json over = const {}}) => {
  'url': 'https://shop.example/hook',
  'state': state,
  'waiting': 0,
  'lastOkAt': '2026-12-26T07:00:00Z',
  'failingSince': null,
  'oldSecretUntil': null,
  ...over,
};

Json delivery({required int id, required String status, String? error}) => {
  'id': id,
  'at': '2026-12-26T07:00:00Z',
  'type': 'shipment.delivered',
  'status': status,
  'attempts': 1,
  'number': 'T100',
  'httpStatus': error == null ? 200 : 500,
  'error': error,
  'ms': 20,
  'nextAt': null,
};

void main() {
  setUp(startEmptyPhone);

  FakeServer serverWith(List<Json> Function() keys, [Map<String, Answer> more = const {}]) =>
      FakeServer({
        'GET /me': (_) => me(),
        'GET /keys': (_) => {
          'keys': keys(),
          'asks': <Json>[],
          'guideUrl': 'https://dahab.test/developers',
        },
        ...more,
      });

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.pumpAndSettle();
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('حسابي'));
    await tester.pumpAndSettle();
    await tap(tester, 'الربط مع أنظمتك');
  }

  testWidgets('أول مفتاح تجريبي: بلا رمز، ويظهر مرة واحدة ويُنسخ', (tester) async {
    final keys = <Json>[];
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (
      call,
    ) async {
      if (call.method == 'Clipboard.setData') copied = (call.arguments as Map)['text'] as String;
      return null;
    });
    final server = serverWith(() => keys, {
      'POST /keys': (_) {
        keys.add(apiKey());
        return {'key': apiKey(), 'secret': 'dhb_test_secret'};
      },
      'GET /keys/5/webhook': (_) => null,
    });
    await open(tester, server);
    expect(find.text('كيف تبدأ؟'), findsOneWidget);
    await tap(tester, 'مفتاح جديد');
    expect(find.text('محاسبة'), findsNothing);
    await tester.enterText(find.byType(TextField).first, 'متجر الموقع');
    await tester.pump();
    await tap(tester, 'أنشئ المفتاح');
    expect(server.lastTo('POST /keys'), {
      'name': 'متجر الموقع',
      'mode': 'test',
      'work': 'store',
      'powers': <String>[],
      'storeIds': null,
      'addresses': <String>[],
    });
    expect(find.text('dhb_test_secret'), findsOneWidget);
    await tap(tester, 'انسخه');
    expect(copied, 'dhb_test_secret');
    await tap(tester, 'حفظته');
    expect(find.text('dhb_test_secret'), findsNothing);
    expect(find.text('أضف عنوان الإشعارات'), findsOneWidget);
  });

  testWidgets('الحقيقي: رمز على الهاتف، ومتجر واحد، وعنوان خاطئ يُقال تحته', (tester) async {
    final server = serverWith(() => [apiKey(mode: 'live')], {
      'POST /owner-code': (_) => {'ok': true},
      'POST /keys': (body) => switch (body) {
        {'addresses': ['خطأ']} => const Refusal(422, 'invalid', 'خطأ', {
          'addresses.0': 'عنوان السيرفر غير صحيح',
        }),
        {'code': _} => {'key': apiKey(mode: 'live'), 'secret': 'dhb_live_secret'},
        _ => const Refusal(409, 'code_needed', 'يحتاج رمزاً'),
      },
    });
    await open(tester, server);
    await tap(tester, 'مفتاح جديد');
    await tester.enterText(find.byType(TextField).first, 'متجر الموقع');
    await tap(tester, 'حقيقي');
    await tap(tester, 'إعدادات أخرى');
    await tap(tester, 'كل المتاجر');
    await tap(tester, 'المنصور');
    await tester.enterText(find.byType(TextField).last, 'خطأ');
    await tester.pump();
    await tap(tester, 'أنشئ المفتاح');
    expect(find.text('عنوان السيرفر غير صحيح'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '203.0.113.7\n203.0.113.8');
    await tester.pump();
    await tap(tester, 'أنشئ المفتاح');
    await tester.enterText(find.byType(TextField).last, '222222');
    await tap(tester, 'أوافق');
    expect(find.text('dhb_live_secret'), findsOneWidget);
    final sent = server.lastTo('POST /keys');
    expect(sent['storeIds'], [2]);
    expect(sent['addresses'], ['203.0.113.7', '203.0.113.8']);
    expect(sent['code'], '222222');
  });

  testWidgets('المال للحساب كله: لا يُسأل عن متجر، والعودة إلى التجريبي تغلقه', (tester) async {
    final server = serverWith(() => const []);
    await open(tester, server);
    await tap(tester, 'مفتاح جديد');
    await tap(tester, 'حقيقي');
    await tap(tester, 'إعدادات أخرى');
    expect(find.text('كل المتاجر'), findsOneWidget);
    await tap(tester, 'قراءة الكشوف والرصيد');
    expect(find.text('كل المتاجر'), findsNothing);
    await tap(tester, 'تجريبي');
    expect(find.text('قراءة الكشوف والرصيد'), findsNothing);
    expect(find.text('كل المتاجر'), findsOneWidget);
  });

  testWidgets('عنوان الإشعارات ثم «جرّب الآن» ثم السجل وإعادة ما فشل', (tester) async {
    Json? hook;
    final server = serverWith(() => [apiKey()], {
      'GET /keys/5/webhook': (_) => hook,
      'PUT /keys/5/webhook': (_) {
        hook = webhook();
        return {'secret': 'whsec_abc'};
      },
      'POST /keys/5/try': (_) => {'number': 'T100'},
      'GET /keys/5/log': (_) => {
        'requests': [
          {
            ...{'id': 1, 'at': '2026-12-26T07:00:00Z', 'method': 'POST', 'path': '/v1/shipments'},
            ...{'status': 422, 'code': 'invalid_phone', 'note': '0770***0000', 'ms': 9},
          },
        ],
        'deliveries': [
          delivery(id: 8, status: 'failed', error: 'أجاب السيرفر 500'),
          delivery(id: 7, status: 'sent'),
        ],
      },
      'POST /keys/5/deliveries/8/resend': (_) => {'ok': true},
    });
    await open(tester, server);
    await tap(tester, 'متجر الموقع');
    await tap(tester, 'أضف عنوان الإشعارات');
    await tester.enterText(find.byType(TextField), 'https://shop.example/hook');
    await tap(tester, 'احفظ');
    expect(find.text('whsec_abc'), findsOneWidget);
    await tap(tester, 'حفظته');
    expect(find.text('يعمل'), findsOneWidget);
    await tap(tester, 'جرّب الآن');
    expect(find.text('سُلّمت الشحنة التجريبية'), findsOneWidget);
    await tap(tester, 'افتح السجل');
    expect(find.text('لم يصل: أجاب السيرفر 500'), findsOneWidget);
    await tester.tap(find.text('أعد إرساله').first);
    await tester.pumpAndSettle();
    expect(server.received.last.$1, 'GET /keys/5/log');
    await tap(tester, 'أرسل إلينا');
    expect(find.textContaining('رُفض: invalid_phone'), findsOneWidget);
  });

  testWidgets('مفتاح عرفه غيره: ينتهي القديم الآن، والعادي يبقى يوماً وينهيه بيده', (tester) async {
    var key = apiKey();
    final server = serverWith(() => [key], {
      'GET /keys/5/webhook': (_) => webhook(),
      'POST /keys/5/replace': (body) {
        if (body['isExposed'] == false) {
          key = apiKey(over: {'oldWorksUntil': '2026-12-27T07:00:00Z'});
        }
        return {'key': key, 'secret': 'dhb_new_secret'};
      },
      'POST /keys/5/end-old': (_) {
        key = apiKey();
        return {'ok': true};
      },
      'POST /keys/5/webhook/secret': (_) => {'secret': 'whsec_new'},
    });
    await open(tester, server);
    await tap(tester, 'متجر الموقع');
    await tap(tester, 'بدّل المفتاح');
    await tap(tester, 'عرفه غيري');
    expect(server.lastTo('POST /keys/5/replace'), {'isExposed': true});
    expect(find.textContaining('القديم انتهى'), findsOneWidget);
    await tap(tester, 'حفظته');
    expect(find.text('أنهِ القديم'), findsNothing);
    await tap(tester, 'بدّل المفتاح');
    await tap(tester, 'تبديل عادي');
    await tap(tester, 'حفظته');
    await tap(tester, 'أنهِ القديم');
    expect(find.text('أنهِ القديم'), findsNothing);
    await tap(tester, 'سر جديد للتوقيع');
    await tap(tester, 'عرفه غيري');
    expect(server.lastTo('POST /keys/5/webhook/secret'), {'isExposed': true});
  });

  testWidgets('نظام لا يعرف واجهتنا: رابط، ثم أول طلب، ثم مطابقة حقوله', (tester) async {
    Json? intake;
    Json seen({Json over = const {}}) => {
      'lastAt': '2026-12-26T07:00:00Z',
      'paths': [
        {'path': 'customer.mobile', 'sample': '07701234567'},
        {'path': 'order.sum', 'sample': '45'},
        {'path': 'order.where', 'sample': 'البصرة، العشار'},
        {'path': 'order.no', 'sample': '1001'},
      ],
      'fields': [
        {'field': 'phone', 'path': 'customer.mobile'},
        {'field': 'address', 'path': 'order.where'},
        {'field': 'reference', 'path': 'order.no'},
      ],
      'isSaved': false,
      'needed': ['phone', 'address', 'amount', 'reference'],
      'inThousands': false,
      'asksThousands': true,
      'created': 0,
      'waiting': 1,
      'refused': 0,
      'problems': <Json>[],
      'changed': <Json>[],
      ...over,
    };
    final server = serverWith(() => [apiKey()], {
      'GET /keys/5/webhook': (_) => null,
      'GET /keys/5/intake': (_) => intake,
      'POST /keys/5/intake': (_) {
        intake = seen();
        return {'url': 'https://api.test/v1/in/token'};
      },
      'PUT /keys/5/intake': (_) => intake = seen(
        over: {
          ...{'isSaved': true, 'waiting': 0, 'refused': 1},
          'problems': [
            {
              ...{'id': 1, 'at': '2026-12-26T07:00:00Z', 'reference': '1001', 'name': null},
              ...{'phone': '07701234567', 'text': 'المبلغ فارغ'},
            },
          ],
        },
      ),
      'POST /keys/5/intake/retry': (_) => intake = seen(
        over: {
          ...{'isSaved': true, 'waiting': 0, 'created': 1},
          'changed': [
            {
              ...{'id': 1, 'at': '2026-12-26T07:00:00Z', 'reference': '1001', 'name': null},
              ...{'phone': null, 'text': 'أُعيد بمبلغ 50,000 د.ع'},
            },
          ],
        },
      ),
    });
    await open(tester, server);
    await tap(tester, 'متجر الموقع');
    await tap(tester, 'نظامك لا يعرف واجهتنا؟');
    expect(find.text('كيف يعمل؟'), findsOneWidget);
    await tap(tester, 'أنشئ الرابط');
    expect(find.text('https://api.test/v1/in/token'), findsOneWidget);
    await tap(tester, 'حفظته');

    // المبلغ لم نعرفه، فلا يُحفظ قبل اختياره
    await tap(tester, 'احفظ وأنشئ الشحنات');
    expect(server.allTo('PUT /keys/5/intake'), isEmpty);
    await tap(tester, 'اختر مكانه');
    await tap(tester, '45');
    await tap(tester, 'المبالغ مكتوبة بالألف');
    await tap(tester, 'احفظ وأنشئ الشحنات');
    final sent = server.lastTo('PUT /keys/5/intake');
    expect(sent['inThousands'], true);
    expect((sent['fields'] as List).last, {'field': 'amount', 'path': 'order.sum'});

    expect(find.text('الطلب 1001'), findsOneWidget);
    await tap(tester, 'أعد المحاولة');
    expect(find.text('المبلغ فارغ'), findsNothing);
    expect(find.text('أُعيدت بمبلغ آخر'), findsOneWidget);
    expect(find.textContaining('أُنشئت في آخر 7 أيام: 1'), findsOneWidget);
  });

  testWidgets('ربط حقيقي توقف: يعرف من الرئيسية، ويفتحه', (tester) async {
    final server = serverWith(
      () => [
        apiKey(mode: 'live', over: {'webhook': 'paused'}),
        apiKey(id: 6, over: {'name': 'تجربة', 'webhook': 'paused'}),
      ],
      {'GET /keys/5/webhook': (_) => webhook(state: 'paused')},
    );
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    expect(find.text('توقفت إشعاراته: سيرفرك لا يستقبل'), findsOneWidget);
    await tap(tester, 'متجر الموقع');
    expect(find.text('بدّل المفتاح'), findsOneWidget);
  });

  testWidgets('أوقفناه لاستعمال غريب: يعيده صاحبه، أو يوقفه نهائياً بعد سؤال', (tester) async {
    var keys = [
      apiKey(mode: 'live', over: {'pausedAt': '2026-12-26T07:00:00Z'}),
    ];
    final server = serverWith(() => keys, {
      'GET /keys/5/webhook': (_) =>
          webhook(state: 'paused', over: {'failingSince': '2026-12-23T07:00:00Z', 'waiting': 40}),
      'POST /keys/5/webhook/resume': (_) => {'ok': true},
      'POST /keys/5/resume': (_) {
        keys = [apiKey(mode: 'live')];
        return {'ok': true};
      },
      'POST /keys/5/stop': (_) {
        keys = [];
        return {'ok': true};
      },
    });
    await open(tester, server);
    await tap(tester, 'متجر الموقع');
    expect(find.textContaining('وينتظر 40'), findsOneWidget);
    await tap(tester, 'أعده');
    await tap(tester, 'أعده للعمل');
    expect(find.text('أعده للعمل'), findsNothing);
    expect(find.text('جرّب الآن'), findsNothing);
    await tap(tester, 'أوقفه نهائياً');
    await tap(tester, 'أوقفه');
    expect(find.text('كيف تبدأ؟'), findsOneWidget);
  });

  testWidgets('منصة تريد أن تعمل باسمه: يوافق برمز من الرئيسية، ثم يخرج منها', (tester) async {
    final asks = <Json>[
      {'id': 9, 'partnerName': 'سوق النجف', 'askedAt': '2026-12-26T07:00:00Z'},
    ];
    final keys = <Json>[];
    final server = serverWith(() => keys, {
      'GET /keys': (_) => {'keys': keys, 'asks': asks, 'guideUrl': ''},
      'POST /owner-code': (_) => {'ok': true},
      'POST /partner-asks/9/answer': (_) {
        asks.clear();
        keys.add(
          apiKey(mode: 'live', over: {'name': 'سوق النجف', 'isPartner': true, 'takesMoney': true}),
        );
        return {'ok': true};
      },
      'POST /keys/5/stop': (_) {
        keys.clear();
        return {'ok': true};
      },
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    expect(find.text('سوق النجف يريد أن يعمل باسمك'), findsOneWidget);
    await tap(tester, 'أوافق');
    await tester.enterText(find.byType(TextField).last, '123456');
    await tap(tester, 'أوافق');
    expect(server.lastTo('POST /partner-asks/9/answer'), {'agree': true, 'code': '123456'});
    expect(find.text('سوق النجف يريد أن يعمل باسمك'), findsNothing);

    await tester.tap(find.byTooltip('حسابي'));
    await tester.pumpAndSettle();
    await tap(tester, 'الربط مع أنظمتك');
    await tap(tester, 'سوق النجف');
    expect(find.text('بدّل المفتاح'), findsNothing);
    await tap(tester, 'اخرج منه');
    expect(find.textContaining('مالك يستلمه سوق النجف'), findsOneWidget);
    await tap(tester, 'اخرج منه');
    expect(server.received.where((one) => one.$1 == 'POST /keys/5/stop'), hasLength(1));
    expect(find.text('كيف تبدأ؟'), findsOneWidget);
  });
}
