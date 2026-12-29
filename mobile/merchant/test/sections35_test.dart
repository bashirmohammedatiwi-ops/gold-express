import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> tap(WidgetTester tester, String label) async {
    final target = find.text(label).last;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Future<FakeServer> open(WidgetTester tester) async {
    await tester.runAsync(loadFonts);
    tester.view
      ..physicalSize = const Size(320, 820)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    final server = FakeServer({'GET /me': (_) => me()});
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tap(tester, 'شحناتي');
    return server;
  }

  testWidgets('تظهر الحالات اليومية والمكان بلا تمرير أفقي حتى بعرض 320', (tester) async {
    final server = await open(tester);
    for (final label in ['تحتاجك 1', 'جارية 4', 'راجعة 2', 'سُلّمت', 'كل الحالات', 'كل الجارية']) {
      final option = find.text(label);
      expect(option.hitTestable(), findsOneWidget, reason: label);
      expect(tester.getRect(option).left, greaterThanOrEqualTo(0));
      expect(tester.getRect(option).right, lessThanOrEqualTo(320));
    }
    await tap(tester, 'كل الجارية');
    await tap(tester, 'جاهز للطباعة');
    const filters = {'view': 'running', 'place': 'yours', 'mark': 'unprinted'};
    expect(server.queries['GET /shipments'], filters);
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, filters);
    expect(find.text('جاهز للطباعة').hitTestable(), findsOneWidget);
    await tap(tester, 'جاهز للطباعة');
    await tap(tester, 'كل الجارية');
    expect(server.queries['GET /shipments'], {'view': 'running'});
    expect(tester.takeException(), isNull);
  });

  testWidgets('تصل للحالة الأخيرة بخط كبير ثم تنتقل مباشرة إلى المسلّمة اليوم', (tester) async {
    final server = await open(tester);
    tester.platformDispatcher
      ..textScaleFactorTestValue = 1.8
      ..platformBrightnessTestValue = Brightness.dark;
    await tester.pumpAndSettle();
    await tap(tester, 'كل الحالات');
    await tap(tester, 'انتهت بلا تسليم');
    expect(server.queries['GET /shipments'], {'view': 'ended'});
    expect(find.text('انتهت بلا تسليم'), findsOneWidget);
    await tap(tester, 'سُلّمت');
    await tap(tester, 'سُلّمت اليوم فقط');
    expect(server.queries['GET /shipments'], {
      'view': 'delivered',
      'place': 'arrived',
      'mark': 'today',
    });
    expect(tester.takeException(), isNull);
  });
}
