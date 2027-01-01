import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server, {Size? size}) async {
    tester.view
      ..physicalSize = size ?? const Size(400, 1600)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  AppButton button(WidgetTester tester, String label) =>
      tester.widget<AppButton>(find.widgetWithText(AppButton, label).last);

  Json accountant() =>
      me(job: 'accountant', powers: const ['money.use', 'fee.read', 'exports.download']);
  final registered = {
    'destination': {
      'method': 'at_branch',
      'receivers': ['علي حسن'],
      'heldUntil': null,
      'waiting': null,
    },
  };
  final paused = payout(over: {'ownerBy': '2026-12-28T15:00:00Z', 'mayConfirm': true});

  testWidgets('إلغاء طلب المبلغ يُسأل عنه قبل أن يضيع دوره', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => accountant(),
      'GET /money': (_) => money(over: {'open': payout()}),
      'POST /payouts/2042/cancel': (_) => payout(status: 'cancelled'),
    });
    await open(tester, server);
    await tap(tester, 'ألغِ طلب المبلغ');
    await tap(tester, 'لا');
    expect(server.allTo('POST /payouts/2042/cancel'), isEmpty);
    await tap(tester, 'ألغِ طلب المبلغ');
    await tap(tester, 'نعم، ألغه');
    expect(server.allTo('POST /payouts/2042/cancel'), hasLength(1));
  });

  testWidgets('المحاسب يبدأ من المال، ويطلبه كله بسحبة', (tester) async {
    Json? asked;
    final server = FakeServer({
      'GET /me': (_) => accountant(),
      'GET /money': (_) => money(
        over: asked == null
            ? registered
            : {...registered, 'available': 0, 'reserved': 2150000, 'open': payout()},
      ),
      'POST /payouts': (body) {
        asked = body;
        return payout();
      },
    });
    await open(tester, server);
    expect(find.text('جاهز لك الآن'), findsOneWidget);
    // رقم واحد لكل معنى: الجاهز مرة، وما بعده في مكانه
    expect(find.text('2,150,000'), findsOneWidget);
    expect(find.text('عند المندوبين'), findsOneWidget);
    expect(find.textContaining('محجوز'), findsNothing);
    // ليس له قسم الطلبات، فلا يأخذه إليه سطرها
    await tap(tester, 'طلبات لم تصل بعد');
    expect(find.text('يأتيك بعده'), findsOneWidget);
    await tap(tester, 'اطلب المبلغ');
    expect(find.text('علي حسن'), findsOneWidget);
    // الطريقة يغيرها صاحب الحساب وحده
    await tap(tester, 'من فرع النجف، نقداً');
    expect(find.text('كيف تستلمه؟'), findsNothing);
    await slide(tester, 'اطلب 2,150,000');
    expect(asked, containsPair('amount', null));
    expect(asked, containsPair('method', 'at_branch'));
    expect(asked!['requestId'], hasLength(36));
    expect(find.text('طلبت من الفرع'), findsOneWidget);
    expect(find.text('2,150,000'), findsOneWidget);
    expect(find.text('يراجعه الفرع'), findsOneWidget);
    expect(find.text('تستلمه نقداً من فرع النجف'), findsOneWidget);
    expect(find.text('اطلب المبلغ'), findsNothing);
  });

  testWidgets('المحاسب لا يطلب المال قبل أن يسجل صاحب الحساب من يستلمه', (tester) async {
    await open(tester, FakeServer({'GET /me': (_) => accountant()}));
    expect(find.textContaining('لم يُسجل من يستلم المال بعد'), findsOneWidget);
    expect(find.text('اطلب المبلغ'), findsNothing);
  });

  testWidgets('من يُدفع له عند التسليم يرى سقفه وما استعمل منه', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => accountant(),
      'GET /money': (_) => money(
        over: {
          'early': {'ceiling': 1000000, 'used': 320000, 'isPaused': false},
        },
      ),
    });
    await open(tester, server);
    expect(find.text('1,000,000'), findsOneWidget);
    expect(find.text('320,000'), findsOneWidget);
    expect(find.textContaining('متوقف الآن'), findsNothing);
  });

  testWidgets('من يستلم الشريك ماله يعرف ذلك ولا يطلبه', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /money': (_) => money(over: {'payeeName': 'منصة سوق دجلة'}),
    });
    await open(tester, server);
    await tap(tester, 'المال');
    expect(find.textContaining('يستلم مالك منصة سوق دجلة'), findsOneWidget);
    expect(find.text('وصل، ويخرج لشريكك'), findsOneWidget);
    expect(find.text('اطلب المبلغ'), findsNothing);
  });

  testWidgets('كشف الشريك يقول حق أي تاجر كل سطر، ولا يفتح شحنته', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /payouts': (_) => page([payout(id: 118)]),
      'GET /payouts/118': (_) => payout(id: 118),
      'GET /dues': (_) => page([
        {
          ...{'id': 1, 'at': '2026-12-25T09:00:00Z', 'kind': 'delivery', 'number': '260000001'},
          ...{'recipientName': 'مريم حسن', 'cash': 50000, 'fee': 5000, 'amount': 45000},
          ...{'place': 'paid', 'merchantId': 8, 'merchantName': 'متجر الياسمين'},
        },
      ]),
    });
    await open(tester, server);
    await tap(tester, 'المال');
    await tap(tester, 'كشف 118');
    expect(find.text('من متجر الياسمين'), findsOneWidget);
    await tap(tester, 'مريم حسن');
    expect(find.text('من متجر الياسمين'), findsOneWidget);
  });

  testWidgets('جزء من المبلغ: يعرف ما يصله قبل أن يطلب', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /payout-offer': (_) => {'amount': 980000, 'lineCount': 20, 'smallest': 40000},
      'POST /payouts': (_) => payout(),
    });
    await open(tester, server);
    await tap(tester, 'المال');
    await tap(tester, 'اطلب المبلغ');
    await tap(tester, 'من فرع النجف، نقداً');
    await tap(tester, 'نرسله إليك نقداً');
    await tap(tester, 'جزء منه');
    expect(find.text('اكتب المبلغ'), findsOneWidget);
    await typeOnPad(tester, '1000000');
    await tester.pump(const Duration(milliseconds: 500));
    await tester.pumpAndSettle();
    expect(server.queries['GET /payout-offer'], {'amount': '1000000'});
    expect(find.textContaining('فيصلك 980,000: 20 طلباً'), findsOneWidget);
    await slide(tester, 'اطلب 980,000');
    expect(server.lastTo('POST /payouts'), containsPair('amount', 1000000));
    expect(server.lastTo('POST /payouts'), containsPair('method', 'sent'));
  });

  testWidgets('ما قلّ عن أقل دفعة لا يُطلب، وما عليه يظهر ناقصاً', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => accountant(),
      'GET /money': (_) => money(over: {...registered, 'available': 20000, 'owes': 45000}),
    });
    await open(tester, server);
    expect(find.text('أقل ما تطلبه 50,000، فيبقى لك حتى يزيد.'), findsOneWidget);
    expect(find.text('اطلب المبلغ'), findsNothing);
    expect(find.text('-45,000'), findsOneWidget);
  });

  testWidgets('صاحب الحساب يجد الطلب الموقوف في الرئيسية ويؤكده', (tester) async {
    Json now = paused;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /money': (_) => money(over: {'open': now}),
      'POST /payouts/2042/confirm': (_) => now = payout(),
    });
    await open(tester, server);
    expect(find.text('أوقفنا طلب 2,150,000'), findsOneWidget);
    expect(find.textContaining('طُلب من حساب رنا سالم'), findsOneWidget);
    await tap(tester, 'ألغِه');
    expect(find.text('تلغي طلب المبلغ؟'), findsOneWidget);
    await tap(tester, 'لا');
    await tap(tester, 'أكّده');
    expect(find.text('أوقفنا طلب 2,150,000'), findsNothing);
  });

  testWidgets('الكشف: كيف صار الصافي، وأسطره بلا ملف الشحنة للمحاسب', (tester) async {
    final paid = payout(
      id: 118,
      status: 'paid',
      over: {'paidAt': '2026-12-25T09:00:00Z', 'receiverName': 'ليان سعد', 'mayCancel': false},
    );
    final server = FakeServer({
      'GET /me': (_) => accountant(),
      'GET /payouts': (_) => page([paid]),
      'GET /payouts/118': (_) => paid,
      'POST /tickets': (_) => {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
      'GET /dues': (_) => page([
        {
          ...{'id': 1, 'at': '2026-12-25T09:00:00Z', 'kind': 'delivery', 'number': '260000001'},
          ...{'recipientName': 'مريم حسن', 'cash': 50000, 'fee': 5000, 'amount': 45000},
          'place': 'paid',
          ...{'merchantId': 1, 'merchantName': null},
        },
      ]),
    });
    await open(tester, server);
    await tap(tester, 'كشف 118');
    expect(server.queries['GET /dues'], {'payoutId': '118'});
    expect(find.text('− 215,000'), findsOneWidget);
    expect(find.textContaining('استلمه ليان سعد'), findsOneWidget);
    await tap(tester, 'مريم حسن');
    expect(find.text('مبلغ مريم حسن غير صحيح؟'), findsOneWidget);
    expect(find.text('في الحساب 45,000'), findsOneWidget);
    // ليس له ملف الشحنة
    expect(find.text('افتح الطلب'), findsNothing);
    expect(button(tester, 'أرسل').onPressed, isNull);
    await tester.enterText(find.byType(TextField), 'المتفق عليه 47,000');
    await tester.pump();
    await tap(tester, 'أرسل');
    expect(server.lastTo('POST /tickets'), containsPair('problem', 'wrong_line'));
    expect(server.lastTo('POST /tickets'), containsPair('number', '260000001'));
    expect(find.text('وصلتنا رسالتك'), findsOneWidget);
  });

  testWidgets('من يستلم المال يُسجل برمز', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /rules': (_) => {'allowOpen': true, 'allowPartial': true, 'minPercent': null},
      'PUT /payout-destination': (_) => {
        'method': 'at_branch',
        'receivers': ['علي حسن'],
        'heldUntil': '2026-12-27T09:00:00Z',
        'waiting': null,
      },
    });
    await open(tester, server);
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    await tap(tester, 'قواعد متجرك');
    await tap(tester, 'من فرع النجف، نقداً');
    expect(button(tester, 'احفظ').onPressed, isNull);
    await tester.enterText(find.byType(TextField), 'علي حسن');
    await tester.pumpAndSettle();
    await tap(tester, 'احفظ');
    expect(find.textContaining('سيتغير من يستلم مالك'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '123456');
    await tester.pumpAndSettle();
    expect(server.lastTo('PUT /payout-destination'), {
      'method': 'at_branch',
      'receivers': ['علي حسن'],
      'code': '123456',
    });
    expect(find.text('كيف تستلم مالك؟'), findsNothing);
  });

  testWidgets('من لا يرى المال لا قسم له', (tester) async {
    final server = FakeServer({'GET /me': (_) => me(job: 'order_entry', powers: const [])});
    await open(tester, server);
    expect(find.text('مالي'), findsNothing);
    expect(find.text('المال'), findsNothing);
    expect(server.received.where((one) => one.$1 == 'GET /money'), isEmpty);
  });

  testWidgets('ليلاً بخط كبير على هاتف ضيق: الطلب يُقرأ ويُضغط', (tester) async {
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.6;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    final server = FakeServer({
      'GET /me': (_) => accountant(),
      'GET /money': (_) => money(over: registered),
      'POST /payouts': (_) => payout(),
    });
    await open(tester, server, size: const Size(320, 640));
    await tap(tester, 'اطلب المبلغ');
    expect(tester.takeException(), isNull);
    await tap(tester, 'جزء منه');
    expect(tester.takeException(), isNull);
  });
}
