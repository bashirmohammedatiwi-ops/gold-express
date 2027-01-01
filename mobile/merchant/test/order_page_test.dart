import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';
import 'writing.dart';

/// صفحة الطلب: أين هو، وما الخطوة التي عليه، وما يُعمل به قبل أن يأخذه المندوب
void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(360, 2200)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    if (find.text('الطلبات').evaluate().isNotEmpty) await press(tester, 'الطلبات');
    await press(tester, 'مريم حسن');
  }

  Json owner() => me();
  Json packer() => me(job: 'packing', powers: const []);
  Json next(String step) => {'step': step, 'text': step};

  testWidgets('بقية الطرود تقول «وصل» كما تقولها كل شاشة، لا «سُلّم»', (tester) async {
    Json other(int no, String title) => {
      'number': '26000000$no',
      'no': no,
      'status': 'delivered',
      'title': title,
      'codAmount': 10000,
      'fee': 0,
    };
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => owner(),
        'GET /shipments/260000001': (_) => shipmentFile(
          over: {
            'parcel': {'order': '260000001', 'no': 1, 'of': 3},
            'siblings': [other(2, 'سُلّم'), other(3, 'سُلّم جزئياً')],
          },
        ),
      }),
    );
    expect(find.text('وصل، 10,000'), findsOneWidget);
    expect(find.text('وصل جزئياً، 10,000'), findsOneWidget);
  });

  for (final (place, payoutId, said, note) in [
    ('waiting', null, 'ماله عند المندوب', 'يصير جاهزاً لك عندما يصل الفرع'),
    ('available', null, 'ماله جاهز لك', 'تطلبه من «المال»'),
    ('reserved', 2042, 'ماله في كشف 2042', 'لم تستلمه بعد'),
    ('held', null, 'نتحقق من ماله', 'فيه مشكلة مفتوحة'),
    ('paid', 2042, 'استلمت ماله', 'في كشف 2042'),
  ]) {
    testWidgets('طلب وصل يقول أين ماله الآن: $place', (tester) async {
      await open(
        tester,
        FakeServer({
          'GET /me': (_) => owner(),
          'GET /payouts/2042': (_) => payout(),
          'GET /dues': (_) => page([]),
          'GET /shipments/260000001': (_) => shipmentFile(
            over: {
              ...{'place': 'arrived', 'stage': null, 'mayEdit': false, 'mayPrint': false},
              'due': {'place': place, 'payoutId': payoutId},
            },
          ),
        }),
      );
      expect(find.text(said), findsOneWidget);
      expect(find.text(note), findsOneWidget);
      expect(find.text('صار في حسابك.'), findsNothing);
      if (payoutId == null) return;
      await press(tester, said);
      expect(find.textContaining('$payoutId'), findsWidgets);
      expect(find.text(said), findsNothing);
    });
  }

  testWidgets('من لا يرى المال، وخادم سابق لا يقول أين هو: تبقى الجملة العامة', (tester) async {
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => owner(),
        'GET /shipments/260000001': (_) => shipmentFile(
          over: {'place': 'arrived', 'stage': null, 'mayEdit': false, 'mayPrint': false},
        ),
      }),
    );
    expect(find.text('صار في حسابك.'), findsOneWidget);
    expect(find.textContaining('ماله'), findsNothing);
  });

  for (final (place, stop, said) in [
    ('yours', 0, 'عندك، لم يُرسل بعد'),
    ('company', 1, 'عند الشركة'),
    ('courier', 2, 'مع المندوب'),
    ('arrived', 3, 'وصل'),
  ]) {
    testWidgets('يقول أين هو بين المحطات الأربع: $place', (tester) async {
      await open(
        tester,
        FakeServer({
          'GET /me': (_) => owner(),
          'GET /shipments/260000001': (_) => shipmentFile(
            over: {
              'place': place,
              'stage': null,
              'mayEdit': place == 'yours',
              'mayPrint': place == 'yours',
            },
          ),
        }),
      );
      expect(tester.widget<Road>(find.byType(Road)).at, stop);
      expect(find.text(said), findsWidgets);
      // الإضافة والإبقاء والإلغاء لما عنده وحده
      final isHere = place == 'yours' ? findsOneWidget : findsNothing;
      expect(find.text('أضف طرداً إلى هذا الطلب'), isHere);
      expect(find.text('أبقه عندي'), isHere);
      expect(find.text('ألغِ الطلب'), isHere);
    });
  }

  testWidgets('الصافي لمن لم يصل طلبه ليس وعداً: يقول متى يصير له', (tester) async {
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => owner(),
        'GET /shipments/260000001': (_) => pickedUp(over: {'place': 'courier', 'stage': 'courier'}),
      }),
    );
    expect(find.text('الصافي لك'), findsOneWidget);
    expect(find.text('يُحسب لك عندما يدفع الزبون.'), findsOneWidget);
  });

  for (final (name, back, charge) in [
    (
      'دفع الزبون الأجرة',
      {'paidByCustomer': 5000, 'owed': 0, 'isCharged': false},
      'دفع الزبون أجرة التوصيل 5,000. لا أجرة عليك.',
    ),
    (
      'في طريقه إليه',
      {'paidByCustomer': 0, 'owed': 3000, 'isCharged': false},
      'تُحسب عليك أجرة الراجع 3,000 عند رجوعه.',
    ),
    (
      'رجع',
      {'paidByCustomer': 0, 'owed': 3000, 'isCharged': true},
      'حُسبت عليك أجرة الراجع 3,000.',
    ),
    ('لا يرى الأجرة', {'paidByCustomer': null, 'owed': null, 'isCharged': true}, null),
  ]) {
    testWidgets('الراجع يقول لماذا رجع وكم عليه: $name', (tester) async {
      await open(
        tester,
        FakeServer({
          'GET /me': (_) => owner(),
          'GET /shipments/260000001': (_) => pickedUp(
            over: {
              ...{'place': 'back', 'placeText': 'راجع إليك', 'stage': null, 'title': 'راجعة إليك'},
              'back': {'why': 'رفض الطلب', ...back},
            },
          ),
        }),
      );
      expect(find.text('السبب: رفض الطلب'), findsOneWidget);
      expect(find.textContaining('راجع إليك'), findsOneWidget);
      expect(
        find.textContaining('أجرة'),
        charge == null ? findsNothing : findsOneWidget,
        reason: 'الأجرة لمن يراها',
      );
      if (charge != null) expect(find.text(charge), findsOneWidget);
    });
  }

  testWidgets('الخطوة التي عليه زر واحد: يطبع، ثم يطلب المندوب', (tester) async {
    var file = shipmentFile(over: {'next': next('print')});
    final server = FakeServer({
      'GET /me': (_) => owner(),
      'GET /shipments/260000001': (_) => file,
      'GET /handover-work': (_) => handoverWork(places: [place()]),
      'POST /labels/printed': (_) {
        file = shipmentFile(over: {'isPrinted': true, 'next': next('ask_courier')});
        return {'ok': true};
      },
    });
    await open(tester, server);
    expect(find.textContaining('بلا ملصق لا يعرف المندوب'), findsOneWidget);
    await tester.tap(find.widgetWithText(AppButton, 'اطبع الملصق'));
    await tester.pumpAndSettle();
    await press(tester, 'طبعته من قبل');
    expect(server.lastTo('POST /labels/printed'), {
      'numbers': ['260000001'],
    });
    await press(tester, 'اطلب المندوب');
    expect(find.text('12 طلباً عندك، لم تُرسل بعد'), findsOneWidget);
    expect(server.allTo('POST /pickups'), isEmpty);
  });

  testWidgets('يبقيه عنده ثم يعيده للمندوب', (tester) async {
    var file = shipmentFile();
    final server = FakeServer({
      'GET /me': (_) => owner(),
      'GET /shipments/260000001': (_) => file,
      'POST /hold-back': (body) {
        final isHeld = body['isHeldBack'] == true;
        file = shipmentFile(over: {'isHeldBack': isHeld, 'next': isHeld ? next('release') : null});
        return {'ok': true};
      },
    });
    await open(tester, server);
    await press(tester, 'أبقه عندي');
    expect(find.text('أبقيته عندك'), findsWidgets);
    expect(find.text('أبقه عندي'), findsNothing);
    await press(tester, 'أعده للمندوب');
    expect(server.allTo('POST /hold-back').map((body) => body['isHeldBack']), [true, false]);
  });

  testWidgets('يضيف طرداً نسيه: ما يلزم وحده، والانقطاع لا يضيف طردين', (tester) async {
    var isOffline = true;
    final server = FakeServer({
      'GET /me': (_) => owner(),
      'GET /shipments/260000001': (_) => shipmentFile(),
      'GET /goods-asked': (_) => {'value': 'off', 'photo': 'off', 'from': 0, 'to': 0},
      'POST /shipments/260000001/parcels': (_) {
        if (isOffline) throw http.ClientException('no network');
        return shipmentFile(
          number: '260000007',
          over: {
            'codAmount': 0,
            'parcel': {'order': '260000001', 'no': 2, 'of': 2},
          },
        );
      },
    });
    await open(tester, server);
    await press(tester, 'أضف طرداً إلى هذا الطلب');
    expect(server.queries['GET /goods-asked'], {'storeId': '1'});
    expect(find.textContaining('بلا أجرة توصيل ثانية'), findsOneWidget);
    expect(find.text('قيمة البضاعة'), findsNothing);
    expect(find.text('صوّر البضاعة'), findsNothing);
    await press(tester, 'أضف الطرد 2');
    expect(find.text('اكتب المبلغ، أو صفراً'), findsOneWidget);
    expect(server.allTo('POST /shipments/260000001/parcels'), isEmpty);
    await writeIn(tester, 'كم يدفع الزبون عنه؟', '45');
    await press(tester, 'أضف الطرد 2');
    expect(find.text('اكتب المبلغ كاملاً'), findsOneWidget);
    await press(tester, 'تقصد 45,000؟');
    expect(writtenIn(tester, 'كم يدفع الزبون عنه؟'), '45,000');
    expect(server.allTo('POST /shipments/260000001/parcels'), isEmpty);
    await writeIn(tester, 'كم يدفع الزبون عنه؟', '0');
    await press(tester, 'أضف الطرد 2');
    expect(find.textContaining('تعذر الاتصال'), findsOneWidget);
    isOffline = false;
    await press(tester, 'أضف الطرد 2');
    final sent = server.allTo('POST /shipments/260000001/parcels');
    expect(sent, hasLength(2));
    expect(sent.first, sent.last);
    expect(sent.last, containsPair('codAmount', 0));
    expect(sent.last['requestId'], hasLength(36));
  });

  testWidgets('البضاعة التي يطلب الفرع صورتها وقيمتها يُسأل عنهما قبل أن يُرفض', (tester) async {
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => owner(),
        'GET /shipments/260000001': (_) => shipmentFile(),
        'GET /goods-asked': (_) => {'value': 'required', 'photo': 'required', 'from': 0, 'to': 0},
      }),
    );
    await press(tester, 'أضف طرداً إلى هذا الطلب');
    expect(find.text('قيمة البضاعة'), findsOneWidget);
    expect(find.text('صوّر البضاعة'), findsOneWidget);
  });

  testWidgets('من يجهّز يرى مكان الطلب وعنوانه بلا مبلغ، بخط كبير ليلاً', (tester) async {
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.6;
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => packer(),
        'GET /shipments': (_) => page([shipment()]),
        'GET /handover-work': (_) => handoverWork(places: [place(ready: 1)]),
        'GET /shipments/260000001': (_) => shipmentFile(over: {'fee': null, 'net': null}),
      }),
    );
    expect(find.byType(Road), findsOneWidget);
    expect(find.textContaining('45,000'), findsNothing);
    expect(find.text('المبلغ'), findsNothing);
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    expect(tester.takeException(), isNull);
  });
}
