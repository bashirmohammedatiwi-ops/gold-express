import 'package:flutter_test/flutter_test.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Finder field(String label) =>
      find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField));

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

  Future<void> write(WidgetTester tester, String label, String text) async {
    await tester.enterText(field(label), text);
    await tester.pumpAndSettle();
  }

  testWidgets('كل موظف يبدأ من عمله، ولا يرى ما ليس له', (tester) async {
    for (final (job, title, tabs) in [
      ('owner', 'تحتاجك', ['الرئيسية', 'شحناتي', 'جديدة', 'حسابي']),
      ('order_entry', 'هاتف الزبون', ['شحناتي', 'جديدة', 'حسابي']),
      ('viewer', 'مريم حسن', ['شحناتي', 'حسابي']),
      ('accountant', 'هاتفك', <String>[]),
    ]) {
      await tester.pumpWidget(const SizedBox());
      await open(tester, FakeServer({'GET /me': (_) => me(job: job, powers: [])}));
      expect(find.text(title), findsOneWidget, reason: job);
      expect(
        [
          for (final tab in tester.widgetList<AppTabBar>(find.byType(AppTabBar)))
            for (final one in tab.tabs) one.label,
        ],
        tabs,
        reason: job,
      );
    }
  });

  testWidgets('شحنة جديدة: كل خطوة تقول ما ينقصها، والمبلغ الناقص يُصحح بضغطة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: []),
      'POST /shipments': (_) => shipmentFile(),
    });
    await open(tester, server);
    await write(tester, 'هاتف الزبون', '٠٧٧٠٥٥٥٠١٢١');
    expect(find.text('اكتب اسم الزبون'), findsOneWidget);
    await write(tester, 'اسم الزبون', 'مريم حسن');
    await tap(tester, 'اختر من القائمة');
    await tester.enterText(find.byType(TextField).last, 'الحسين');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(find.text('حي الحسين'), findsNWidgets(2));
    await tap(tester, 'كربلاء');
    await write(tester, 'أقرب نقطة دالة', 'قرب جامع الرشيد');
    await tap(tester, 'التالي: المبلغ');
    await write(tester, 'المبلغ من الزبون، بالدينار', '45');
    await tap(tester, 'تقصد 45,000؟');
    expect(find.textContaining('أجرة'), findsOneWidget, reason: 'التلميح وحده، والأجرة ليست له');
    await tap(tester, 'احفظ بـ45,000، والتالية');
    expect(find.text('أدخلت الآن: 1'), findsOneWidget);
    final sent = server.lastTo('POST /shipments');
    expect(sent, containsPair('areaId', 13));
    expect(sent, containsPair('governorate', 'karbala'));
    expect(sent, containsPair('codAmount', 45000));
    expect(sent, containsPair('storeId', 1));
    expect(server.received.map((one) => one.$1), isNot(contains('POST /quote')));
  });

  testWidgets('رسالة ملصوقة تملأ الحقول، ويُسأل عن الناقص فقط', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: ['fee.read']),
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
    await open(tester, server);
    await write(tester, 'أو الصق رسالة الزبون', 'مريم حسن 07705550121 الزبير 45 الف');
    await tap(tester, 'رتّبها');
    expect(find.text('احفظ بـ45,000، والتالية'), findsOneWidget);
    expect(find.text('يصلك بعد التسليم'), findsOneWidget);
    expect(find.text('40,000'), findsOneWidget);
    await write(tester, 'المبلغ من الزبون، بالدينار', '3000');
    expect(find.textContaining('يُسجل عليك 2,000'), findsOneWidget);
    await write(tester, 'المبلغ من الزبون، بالدينار', '0');
    expect(find.text('اكتب قيمة البضاعة'), findsOneWidget);
  });

  testWidgets('انقطع الاتصال عند الحفظ: ما كُتب يبقى، والإعادة بالرقم نفسه', (tester) async {
    var isDown = true;
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: []),
      'POST /message-reading': (_) => {
        ...{'name': 'مريم حسن', 'phone': '07705550121', 'phone2': null, 'governorate': 'basra'},
        ...{'areaId': 11, 'landmark': 'قرب جامع الرشيد', 'codAmount': 45000},
      },
      'POST /shipments': (_) =>
          isDown ? const Refusal(503, 'offline', 'تعذر الاتصال') : shipmentFile(),
    });
    await open(tester, server);
    await write(tester, 'أو الصق رسالة الزبون', 'رسالة');
    await tap(tester, 'رتّبها');
    await tap(tester, 'احفظ بـ45,000، والتالية');
    expect(find.text('تعذر الاتصال'), findsOneWidget);
    final first = server.lastTo('POST /shipments')['requestId'];
    isDown = false;
    await tap(tester, 'احفظ بـ45,000، والتالية');
    expect(server.lastTo('POST /shipments')['requestId'], first);
    expect(find.text('أدخلت الآن: 1'), findsOneWidget);
  });

  testWidgets('قائمة الشحنات: القسم والبحث يصلان السيرفر، والملف يعود إليها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    await tap(tester, 'راجعة');
    expect(server.queries['GET /shipments'], {'view': 'returning'});
    await tester.enterText(find.byType(TextField), 'مريم');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(server.queries['GET /shipments'], {'view': 'returning', 'q': 'مريم'});
    await tap(tester, 'مريم حسن');
    expect(find.text('أرسل الحالة للزبون'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await tap(tester, 'سُلّمت');
    expect(server.queries['GET /shipments'], {'view': 'delivered'});
    expect(tester.widget<TextField>(find.byType(TextField)).controller?.text, '');
  });

  testWidgets('قبل الاستلام: تُعدّل وتُلغى. وبعده لا', (tester) async {
    var file = shipmentFile();
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'PUT /shipments/260000001': (_) => file,
      'POST /shipments/260000001/cancel': (_) => file = shipmentFile(
        over: {'mayEdit': false, 'title': 'ملغاة', 'tone': 'bad', 'customerText': null},
      ),
    });
    await open(tester, server);
    await tap(tester, 'مريم حسن');
    await tap(tester, 'عدّلها');
    await write(tester, 'أقرب نقطة دالة', 'مقابل المدرسة');
    await tap(tester, 'احفظ التعديل');
    expect(server.lastTo('PUT /shipments/260000001')['address'], 'مقابل المدرسة');
    await tap(tester, 'ألغها');
    await tap(tester, 'نعم، ألغها');
    expect(find.text('ملغاة'), findsOneWidget);
    expect(find.text('عدّلها'), findsNothing);
    expect(find.text('أرسل الحالة للزبون'), findsNothing);
  });

  for (final (name, brightness, scale) in [
    ('نهاراً بخط 130%', Brightness.light, 1.3),
    ('ليلاً', Brightness.dark, 1.0),
  ]) {
    testWidgets('هاتف ضيق $name: كل شاشة تُقرأ وتُضغط', (tester) async {
      tester.platformDispatcher
        ..platformBrightnessTestValue = brightness
        ..textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearAllTestValues);
      await open(
        tester,
        FakeServer({
          'GET /me': (_) => me(),
          'GET /shipments': (_) => page([
            shipment(over: {'title': 'العنوان ناقص', 'tone': 'waiting', 'need': 'address'}),
            shipment(over: {'title': 'خرجت للتوصيل', 'tone': 'moving', 'courierName': 'حسين علي'}),
          ]),
          'GET /shipments/260000001': (_) => shipmentFile(),
        }),
      );
      tester.view.physicalSize = const Size(360, 1800);
      await tester.pumpAndSettle();
      Future<void> check() async {
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        expect(fontsShown(tester), everyElement(startsWith('packages/')));
      }

      await check();
      await tap(tester, 'شحناتي');
      await check();
      await tap(tester, 'مريم حسن');
      await check();
      await tap(tester, 'عدّلها');
      await tap(tester, 'تفاصيل أكثر');
      await check();
    });
  }
}
