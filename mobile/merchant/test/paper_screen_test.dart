import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);
  Future<void> tap(WidgetTester tester, String text) async {
    final target = find.text(text).last;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(360, 780)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  testWidgets('يمسح بالكاميرا أو يلصق، ويطابق مرة واحدة داخل متجره ثم يرجع إلى القائمة', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'POST /paper-check': (_) => [
        {'status': 'matched', 'number': '260000101'},
        {'status': 'unknown'},
        {'status': 'many'},
      ],
    });
    await open(tester, server);
    await tap(tester, 'للمندوب');
    await tap(tester, 'طابق أوراق الوصولات');
    await tap(tester, 'الكرادة');
    await tester.enterText(find.byType(TextField).last, '١٢٣\n123\nZ-3');
    await tester.pumpAndSettle();
    await tap(tester, 'امسح بالكاميرا');
    server.label = 'SHARED';
    await tap(tester, 'أمام الكاميرا');
    await tap(tester, 'أمام الكاميرا');
    expect(server.allTo('POST /paper-check'), isEmpty);
    await tap(tester, 'راجع القائمة (4)');
    await tap(tester, 'طابق الوصولات (4)');
    expect(server.allTo('POST /paper-check'), hasLength(1));
    expect(server.lastTo('POST /paper-check'), {
      'storeId': 1,
      'codes': ['١٢٣', 'Z-3', 'SHARED'],
    });
    expect(find.text('1 مطابق من 4'), findsOneWidget);
    expect(find.text('افتح الطلب 260000101'), findsOneWidget);
    await tap(tester, 'للمراجعة (3)');
    expect(find.text('افتح الطلب 260000101'), findsNothing);
    expect(find.text('مكرر من سطر 1'), findsOneWidget);
    expect(find.text('أكثر من تطابق'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('طابق الوصولات (4)'), findsOneWidget);
    await tap(tester, 'امسح القائمة');
    expect(find.text('طابق الوصولات (0)'), findsOneWidget);
  });

  testWidgets('الوصولات على عرض 320 مع تكبير الخط والعودة من النتائج', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'POST /paper-check': (_) => [
        {'status': 'matched', 'number': '260000101'},
      ],
    });
    await open(tester, server);
    await tap(tester, 'للمندوب');
    await tap(tester, 'طابق أوراق الوصولات');
    tester.view.physicalSize = const Size(320, 680);
    tester.platformDispatcher.textScaleFactorTestValue = 1.8;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, '260000101');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tap(tester, 'طابق الوصولات (1)');
    expect(find.text('افتح الطلب 260000101'), findsOneWidget);
    await tap(tester, 'عدّل القائمة');
    expect(tester.widget<TextField>(find.byType(TextField).last).controller!.text, '260000101');
    expect(tester.takeException(), isNull);
  });

  testWidgets('المطّلع يملك البحث والمسح عن شحنة دون جرد', (tester) async {
    final server = FakeServer({'GET /me': (_) => me(job: 'viewer', powers: [])});
    await open(tester, server);
    expect(find.text('للمندوب'), findsNothing);
    await tap(tester, 'الطلبات');
    await tester.tap(find.byTooltip('امسح ملصقاً'));
    await tester.pumpAndSettle();
    expect(find.text('طابق أوراق الوصولات'), findsNothing);
    expect(server.allTo('POST /paper-check'), isEmpty);
  });
}
