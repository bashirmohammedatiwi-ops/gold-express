import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:merchant/shipments/order_money.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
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
      tester.widget<AppButton>(find.widgetWithText(AppButton, label));

  testWidgets('الرئيسية: يوافق من البطاقة نفسها، ولا تتكرر الشحنة تحتها', (tester) async {
    var asks = [
      amountAsk(over: {'dueAt': DateTime.now().add(const Duration(minutes: 14)).toIso8601String()}),
      amountAsk(over: {'id': 4, 'number': '260000002', 'recipientName': 'سارة', 'net': -2000}),
    ];
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /amounts': (_) => asks,
      'GET /shipments': (_) => page([
        shipment(over: {'title': 'تنتظر موافقتك على المبلغ', 'need': 'amount'}),
        shipment(number: '260000009', over: {'recipientName': 'زهراء'}),
      ]),
      'POST /amounts/3/answer': (_) => shipmentFile(over: {'codAmount': 40000}),
    });
    await open(tester, server);
    expect(find.textContaining(RegExp(r'^1[34]:\d\d$')), findsOneWidget);
    expect(find.text('الصافي لك 35,000'), findsOneWidget);
    // ما ينتظر جوابه له ذهبي واحد. وما عنده من طلبات بطاقته وحدها تحته
    void hasOneGold() => expect(
      tester
          .widgetList<AppButton>(find.byType(AppButton))
          .where((b) => b.kind == ButtonKind.gold && b.label == 'وافق'),
      hasLength(1),
    );
    hasOneGold();
    // ما لا ينتظره أحد الآن تحت عنوانه بعدده
    expect(find.text('ينتظر جوابك'), findsOneWidget);
    expect(find.widgetWithText(Pill, '1'), findsOneWidget);
    expect(find.text('أجرة التوصيل أكبر منه بـ2,000، وتُحسب عليك'), findsOneWidget);
    expect(find.text('تنتظر موافقتك على المبلغ'), findsNothing);
    expect(find.text('زهراء'), findsOneWidget);
    hasOneGold();
    await tester.pumpAndSettle();
    asks = [asks.last];
    await tester.tap(find.text('وافق').first);
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /amounts/3/answer'), {'answer': 'approve'});
    expect(find.text('وافقت على 40,000'), findsOneWidget);
    expect(find.text('الصافي لك 35,000'), findsNothing);
  });

  testWidgets('فوق حده يرسلها إلى صاحب الحساب، ومن سبقه زميله يعرف من هو', (tester) async {
    var asks = [
      amountAsk(
        over: {
          ...{'kind': 'partial', 'back': 'قطعتان: قميص وحذاء'},
          ...{'net': null, 'overLimit': 'التخفيض 5,000، وحدك 3,000'},
        },
      ),
    ];
    final server = FakeServer({
      'GET /me': (_) => me(job: 'store_manager', powers: ['amount.approve']),
      'GET /amounts': (_) => asks,
      'POST /amounts/3/answer': (_) {
        asks = [];
        return const Refusal(409, 'answered', 'وافق كرار قبلك');
      },
    });
    await open(tester, server);
    expect(find.text('التخفيض 5,000، وحدك 3,000'), findsOneWidget);
    expect(find.textContaining('الصافي لك'), findsNothing);
    expect(find.text('وافق'), findsNothing);
    await tap(tester, 'أرسلها إلى ليان');
    expect(server.lastTo('POST /amounts/3/answer'), {'answer': 'to_owner'});
    expect(find.text('وافق كرار قبلك'), findsOneWidget);
    expect(find.text('أرسلها إلى ليان'), findsNothing);
  });

  testWidgets('من لا يوافق لا يُسأل السيرفر عنه في الرئيسية', (tester) async {
    final server = FakeServer({'GET /me': (_) => me(job: 'store_manager', powers: [])});
    await open(tester, server);
    expect(server.received.map((one) => one.$1), isNot(contains('GET /amounts')));
  });

  testWidgets('ملف الشحنة: يغيّر المبلغ من لوحة الأرقام، ومن لا يوافق يعرف أنه طلب', (
    tester,
  ) async {
    var file = pickedUp(over: {'amount': amount(mayAsk: true)});
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments/260000001': (_) => file,
      'POST /shipments/260000001/amount': (_) => file = pickedUp(
        over: {
          'amount': amount(text: 'ينتظر الموافقة على 40,000 د.ع', tone: 'waiting', mayAsk: true),
        },
      ),
    });
    await open(tester, server);
    await tap(tester, 'مريم حسن');
    await tap(tester, 'غيّر العنوان أو الموعد أو المبلغ');
    await tap(tester, 'المبلغ');
    expect(button(tester, 'اطلب الموافقة').onPressed, isNull);
    await typeOnPad(tester, '40000');
    expect(find.text('يتغير بعد موافقة مديرك أو صاحب الحساب'), findsOneWidget);
    await tap(tester, 'اطلب الموافقة على 40,000');
    expect(server.lastTo('POST /shipments/260000001/amount'), containsPair('amount', 40000));
    expect(
      find.descendant(
        of: find.byType(OrderMoney),
        matching: find.text('ينتظر الموافقة على 40,000 د.ع'),
      ),
      findsOneWidget,
    );
  });

  testWidgets('ملف الشحنة: يجيب من البطاقة، وما وافق عليه يظهر بكلمته', (tester) async {
    var file = pickedUp(
      over: {'amount': amount(ask: amountAsk(), tone: 'waiting', text: 'ينتظر')},
    );
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => me(),
        'GET /shipments/260000001': (_) => file,
        'POST /amounts/3/answer': (_) => file = pickedUp(
          changes: [change('amount', before: '45000', after: '40000')],
          over: {
            'codAmount': 40000,
            'amount': amount(text: 'كان 45,000، ووافق عليه ليان'),
          },
        ),
      }),
    );
    await tap(tester, 'الطلبات');
    await tap(tester, 'مريم حسن');
    expect(find.text('ينتظر'), findsNothing);
    await tap(tester, 'وافق');
    expect(find.textContaining('ينتظر تأكيد الفرع. كان: 45,000'), findsOneWidget);
    expect(find.text('ارفض'), findsNothing);
  });

  testWidgets('قواعد متجري: كل جواب يُحفظ وحده، والنسبة ضمن حدها', (tester) async {
    await tester.runAsync(loadFonts);
    Json rules = {'allowOpen': false, 'allowPartial': true, 'minPercent': null};
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /rules': (_) => rules,
      'PUT /rules': (body) => rules = body,
    });
    await open(tester, server);
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    await tap(tester, 'قواعد متجرك');
    await tap(tester, 'نوافق عنك على تخفيض بسيط');
    expect(server.lastTo('PUT /rules'), {
      ...{'allowOpen': false, 'allowPartial': true, 'minPercent': 90},
    });
    expect(find.textContaining('طلب بـ50,000 نقبل فيه 45,000'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '20');
    await tester.pumpAndSettle();
    expect(find.text('اكتب نسبة من $leastPercent إلى $mostPercent'), findsOneWidget);
    expect(find.text('احفظ النسبة'), findsNothing);
    await tester.enterText(find.byType(TextField), '80');
    await tester.pumpAndSettle();
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
    await tap(tester, 'احفظ النسبة');
    expect(rules['minPercent'], 80);
    await tap(tester, 'نوافق عنك على تخفيض بسيط');
    expect(rules['minPercent'], isNull);
  });

  testWidgets('ليلاً بخط كبير على هاتف ضيق: بطاقة الموافقة تُقرأ وتُضغط', (tester) async {
    await tester.runAsync(loadFonts);
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.3;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => me(),
        'GET /amounts': (_) => [
          amountAsk(over: {'overLimit': 'التخفيض 5,000، وحدك 3,000'}),
        ],
      }),
    );
    tester.view.physicalSize = const Size(360, 1800);
    await tester.pumpAndSettle();
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
    await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  });
}
