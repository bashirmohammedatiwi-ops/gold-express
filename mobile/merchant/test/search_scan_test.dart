import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/home/home_screen.dart';
import 'package:merchant/new_shipment/new_shipment_screen.dart';
import 'package:merchant/shipments/orders_screen.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> tap(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server, {bool large = false}) async {
    tester.view
      ..physicalSize = Size(large ? 320 : 400, large ? 760 : 1400)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    if (large) {
      tester.platformDispatcher
        ..textScaleFactorTestValue = 1.6
        ..platformBrightnessTestValue = Brightness.dark;
      addTearDown(tester.platformDispatcher.clearAllTestValues);
    }
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    if (find.byType(OrdersScreen).evaluate().isEmpty) {
      await tap(tester, find.text('شحناتي').last);
    }
    expect(find.byType(OrdersScreen), findsOneWidget);
  }

  testWidgets('من شحناتي يعود صاحب الحساب إلى الرئيسية ويفتح الإنشاء بعرض 320', (tester) async {
    await open(tester, FakeServer({'GET /me': (_) => me()}), large: true);
    expect(find.byTooltip('امسح شحنة'), findsOneWidget);
    await tap(tester, find.byTooltip('رجوع'));
    expect(find.byType(HomeScreen), findsOneWidget);
    await tap(tester, find.text('شحناتي').last);
    await tap(tester, find.widgetWithText(AppButton, 'شحنة جديدة'));
    expect(find.byType(NewShipmentScreen), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('يبحث بالهاتف المنسوخ ويطابق التنزيل ويحافظ على شرطة الوصل', (tester) async {
    final server = FakeServer({'GET /me': (_) => me()});
    await open(tester, server);
    await tap(tester, find.byTooltip('ابحث'));
    await tester.enterText(find.byType(TextField), '\u200E+٩٦٤ ٧٧٠ ٥٥٥ ٠١٢١');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(server.queries['GET /shipments'], containsPair('q', '07705550121'));
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters['q'], '07705550121');
    expect(find.text('نتائج البحث: 1'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'AB-۱۲۳');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(server.queries['GET /shipments'], containsPair('q', 'AB-123'));
    await tap(tester, find.byTooltip('امسح البحث'));
    expect(find.byType(DownloadAction), findsNothing);
    expect(find.text('نتائج البحث: 1'), findsNothing);
  });

  testWidgets('خدمة الزبائن تمسح وتطابق الوصل والطرد ولا تنشئ أو تجهز أو تنزّل', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments': (_) => page([
        shipment(
          over: {
            'reference': 'BOX-12',
            'fragile': true,
            'parcel': {'order': '260000000', 'no': 2, 'of': 3},
          },
        ),
      ]),
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    expect(find.text('شحنة جديدة'), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    await tap(tester, find.byTooltip('امسح شحنة'));
    expect(find.text('جرد الوصولات'), findsNothing);
    expect(find.text('جهّز ما يأخذه المندوب'), findsNothing);
    server.label = 'BOX-12';
    await tap(tester, find.text('أمام الكاميرا'));
    expect(server.queries['GET /shipments'], {'code': 'BOX-12'});
    expect(find.text('وصل BOX-12'), findsOneWidget);
    expect(find.text('الطرد 2 من 3'), findsOneWidget);
    expect(find.text('قابل للكسر'), findsOneWidget);
    expect(find.text('انسخ الرقم'), findsOneWidget);
    await tap(tester, find.text('امسح غيرها'));
    expect(find.text('أمام الكاميرا'), findsOneWidget);
    expect(find.text('انسخ الرقم'), findsNothing);
  });
}
