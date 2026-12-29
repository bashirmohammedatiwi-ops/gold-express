import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<FakeServer> openAmount(WidgetTester tester, {required bool mayReadFee}) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: [if (mayReadFee) 'fee.read']),
      'POST /message-reading': (_) => {
        'name': 'مريم حسن',
        'phone': '07705550121',
        'phone2': null,
        'governorate': 'basra',
        'areaId': 11,
        'landmark': 'قرب جامع الرشيد',
        'codAmount': 45000,
      },
    });
    await tester.runAsync(loadFonts);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 900);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    expect(
      tester.getCenter(find.text('الهاتف')).dx,
      greaterThan(tester.getCenter(find.text('المبلغ')).dx),
    );
    await pasteMessage(tester, 'مريم حسن 07705550121 الزبير 45 الف');
    expect(find.text('راجع بيانات الرسالة قبل المتابعة'), findsOneWidget);
    await tester.tap(find.text('صحيح، التالي'));
    await tester.pumpAndSettle();
    return server;
  }

  testWidgets('مبلغ الزبون والأجرة والصافي منفصلة وتلتف عند تكبير الخط', (tester) async {
    await openAmount(tester, mayReadFee: true);
    expect(find.text('احفظ بـ45,000، والتالية'), findsOneWidget);
    final fee = find.text('أجرة التوصيل 5,000');
    final net = find.text('يصلك 40,000');
    expect(tester.getCenter(fee).dx, greaterThan(tester.getCenter(net).dx));
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.pumpAndSettle();
    expect(find.text('الخطوة 3 من 3: المبلغ'), findsOneWidget);
    expect(tester.getRect(fee).bottom, lessThanOrEqualTo(tester.getRect(net).top));
    await typeOnPad(tester, '3000');
    expect(net, findsNothing);
    expect(find.textContaining('يُسجل عليك 2,000'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('موظف بلا صلاحية الأجرة يرى الإجمالي وحده بلا طلب تسعير', (tester) async {
    final server = await openAmount(tester, mayReadFee: false);
    expect(find.text('احفظ بـ45,000، والتالية'), findsOneWidget);
    expect(find.text('المبلغ يشمل أجرة التوصيل'), findsOneWidget);
    expect(find.textContaining('يصلك'), findsNothing);
    expect(server.allTo('POST /quote'), isEmpty);
  });
}
