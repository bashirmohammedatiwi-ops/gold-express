import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> tap(WidgetTester tester, Finder target) async {
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, Json file) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'viewer', powers: []),
      'GET /shipments/260000001': (_) => file,
    });
    await tester.runAsync(loadFonts);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(390, 1200);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tap(tester, find.text('مريم حسن'));
    tester.view.physicalSize = const Size(320, 840);
    await tester.pumpAndSettle();
  }

  testWidgets('كل زر ينسخ حقله وحده ولا يشارك بيانات أخرى', (tester) async {
    final copied = <String>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (
      call,
    ) async {
      if (call.method == 'Clipboard.setData') copied.add((call.arguments as Map)['text'] as String);
      return null;
    });
    await open(tester, shipmentFile(over: {'reference': 'R-19', 'notes': 'اتصل قبل الوصول'}));
    expect(find.text('أرسل التتبع'), findsOneWidget);
    expect(copied, isEmpty);
    await tap(tester, find.byTooltip('انسخ رقم الطلب'));
    expect(copied, ['260000001']);
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await tap(tester, find.byTooltip('نسخ العنوان'));
    expect(copied, ['260000001', 'البصرة، الزبير، قرب جامع الرشيد']);
    expect(find.text('R-19'), findsOneWidget);
    expect(find.text('غير مسموح'), findsOneWidget);
  });

  testWidgets('الراجع بلا مسار تسليم أو صافي متوقع أو بيانات غائبة', (tester) async {
    await open(
      tester,
      shipmentFile(
        over: {
          'stage': null,
          'place': 'back',
          'title': 'رجعت إليك',
          'tone': 'returning',
          'address': ' ',
          'customerText': null,
          'fee': null,
          'net': null,
          'steps': <Json>[],
          'mayEdit': false,
          'mayPrint': false,
        },
      ),
    );
    expect(find.text('أرسل التتبع'), findsNothing);
    expect(find.byType(Road), findsNothing);
    expect(find.textContaining('الصافي لك'), findsNothing);
    expect(find.textContaining('أجرة التوصيل'), findsNothing);
    await tap(tester, find.text('ما حدث للطلب'));
    expect(find.text('لم يحدث شيء بعد'), findsOneWidget);
    expect(find.text('آخر ما حدث'), findsNothing);
  });

  testWidgets('حالة المخزن مستقلة عن أحدث تعديل، والحركات مرتبة بخط كبير', (tester) async {
    await open(
      tester,
      pickedUp(
        over: {
          'steps': [
            {'at': '2026-12-26T07:00:00Z', 'title': 'أُنشئت', 'by': 'ليان سعد'},
            {'at': '2026-12-26T11:00:00Z', 'title': 'دخلت المخزن', 'by': 'النجف'},
            {'at': '2026-12-26T11:00:00Z', 'title': 'عُدّلت بياناتها', 'by': null},
          ],
        },
      ),
    );
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.pumpAndSettle();
    expect(tester.widget<Road>(find.byType(Road)).at, 1);
    expect(find.text('عند الشركة'), findsWidgets);
    expect(tester.takeException(), isNull);
    await tap(tester, find.text('ما حدث للطلب'));
    expect(find.textContaining('في مخزننا'), findsOneWidget);
    expect(find.text('آخر ما حدث'), findsOneWidget);
    double top(String title) => tester.getTopLeft(find.text(title)).dy;
    expect(top('عُدّلت بياناته'), lessThan(top('دخل المخزن')));
    expect(top('دخل المخزن'), lessThan(top('أُضيف')));
    expect(tester.takeException(), isNull);
  });
}
