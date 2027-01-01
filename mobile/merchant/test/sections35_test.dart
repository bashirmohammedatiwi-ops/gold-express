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
    await tap(tester, 'الطلبات');
    return server;
  }

  testWidgets('الأماكن الخمسة بأعدادها ظاهرة معاً بلا تمرير أفقي حتى بعرض 320', (tester) async {
    final server = await open(tester);
    for (final label in ['عندك', 'عند الشركة', 'مع المندوب', 'وصلت اليوم', 'راجعة']) {
      final option = find.text(label);
      expect(option.hitTestable(), findsOneWidget, reason: label);
      expect(tester.getRect(option).left, greaterThanOrEqualTo(0));
      expect(tester.getRect(option).right, lessThanOrEqualTo(320));
    }
    await tap(tester, 'بلا ملصق 1');
    const filters = {'view': 'running', 'place': 'yours', 'mark': 'unprinted'};
    expect(server.queries['GET /shipments'], filters);
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, filters);
    expect(find.text('اطبع ملصقاتها قبل أن يأتي المندوب.'), findsOneWidget);
    // ضغطة ثانية ترجع إلى كل ما عنده
    await tap(tester, 'بلا ملصق 1');
    expect(server.queries['GET /shipments'], {'view': 'running', 'place': 'yours'});
    await tap(tester, 'تنتظر جوابك 1');
    expect(find.text('لا نكمل توصيلها قبل جوابك.'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('ما انتهى بلا توصيل يُفتح من «راجعة»، والأماكن سطران بخط كبير', (tester) async {
    final server = await open(tester);
    tester.platformDispatcher
      ..textScaleFactorTestValue = 1.8
      ..platformBrightnessTestValue = Brightness.dark;
    await tester.pumpAndSettle();
    await tap(tester, 'راجعة');
    await tap(tester, 'انتهت بلا توصيل');
    expect(server.queries['GET /shipments'], {'view': 'ended', 'place': 'ended'});
    await tap(tester, 'وصلت اليوم');
    expect(server.queries['GET /shipments'], {
      'view': 'delivered',
      'place': 'arrived',
      'mark': 'today',
    });
    expect(tester.takeException(), isNull);
  });
}
