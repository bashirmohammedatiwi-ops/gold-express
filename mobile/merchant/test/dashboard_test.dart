import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<FakeServer> open(WidgetTester tester, {bool large = false, int unread = 0}) async {
    tester.view
      ..physicalSize = Size(large ? 320 : 360, 720)
      ..devicePixelRatio = 1;
    tester.platformDispatcher
      ..textScaleFactorTestValue = large ? 1.8 : 1
      ..platformBrightnessTestValue = large ? Brightness.dark : Brightness.light;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.runAsync(loadFonts);
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /notices/unread': (_) => {'unread': unread},
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    return server;
  }

  testWidgets('وصول طلب الموافقة لا يزيح أماكن الطلبات من تحت الإصبع', (tester) async {
    tester.view
      ..physicalSize = const Size(360, 720)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    var waiting = false;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /amounts': (_) => waiting ? [amountAsk()] : <Json>[],
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();

    final create = find.text('طلب جديد');
    final position = tester.getCenter(create);
    final places = tester.getCenter(find.text('عندك'));
    expect(find.text('الزبون يدفع أقل'), findsNothing);
    waiting = true;
    await tester.pump(const Duration(seconds: 21));
    await tester.pumpAndSettle();
    expect(find.text('الزبون يدفع أقل').hitTestable(), findsOneWidget);
    expect(tester.getCenter(find.text('عندك')), places);
    expect(tester.getCenter(create), position);
    await tester.tapAt(position);
    await tester.pumpAndSettle();
    expect(find.text('هاتف الزبون'), findsOneWidget);
    expect(server.allTo('POST /amounts/3/answer'), isEmpty);
  });

  testWidgets('على عرض 360 وبخط 130٪ تُرسم الرئيسية بحجم الخط المطلوب', (tester) async {
    tester.view
      ..physicalSize = const Size(360, 740)
      ..devicePixelRatio = 1;
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    // حروف خط الاختبار مربّعة. قياسها يصغّر التبويب حتى إن كان النص العربي يتسع.
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(FakeServer({'GET /me': (_) => me()}).app);
    await tester.pumpAndSettle();
    final label = find.text('الرئيسية');
    expect(label.hitTestable(), findsOneWidget);
    expect(tester.getRect(label).width, closeTo(tester.getSize(label).width, 0.1));
    await expectLater(tester, meetsGuideline(textContrastGuideline));
  });

  testWidgets('ليلاً تبقى أسماء التبويبات غير المختارة واضحة بعد فتح المال', (tester) async {
    tester.view
      ..physicalSize = const Size(360, 800)
      ..devicePixelRatio = 1;
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(FakeServer({'GET /me': (_) => me()}).app);
    await tester.pumpAndSettle();
    for (final name in ['المال', 'الرئيسية']) {
      final tab = find.descendant(of: find.byType(AppTabBar), matching: find.text(name));
      expect(tester.widget<Text>(tab).style?.fontWeight, FontWeight.w700);
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      await tester.tap(tab);
      await tester.pumpAndSettle();
    }
    expect(find.text('طلب جديد'), findsOneWidget);
  });

  testWidgets('لا ينكسر اسم التبويب عند تكبير الخط وتبقى شارة التنبيهات مقروءة', (tester) async {
    await open(tester, large: true, unread: 124);
    expect(tester.getSize(find.byType(AppTabBar)).height, lessThanOrEqualTo(85));
    for (final name in ['الرئيسية', 'الطلبات', 'للمندوب', 'المال']) {
      final tab = find.descendant(of: find.byType(AppTabBar), matching: find.text(name));
      expect(tab.hitTestable(), findsOneWidget);
      expect(tester.widget<Text>(tab).maxLines, 1);
      expect(find.bySemanticsLabel(name), findsOneWidget);
    }
    expect(find.bySemanticsLabel('غير مقروء 124'), findsOneWidget);
    expect(find.text('99+'), findsOneWidget);
  });

  for (final (label, place, mark) in [
    ('عندك', 'yours', null),
    ('عند الشركة', 'company', null),
    ('مع المندوب', 'courier', null),
    ('وصل اليوم', 'arrived', 'today'),
  ]) {
    testWidgets('من الرئيسية إلى $label، يفتح العدد نفسه ويبقى اختياره ظاهراً', (tester) async {
      final server = await open(tester);
      final button = find.text(label).first;
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
      final view = place == 'arrived' ? 'delivered' : 'running';
      final expected = {'view': view, 'place': place, 'mark': ?mark};
      expect(server.queries['GET /shipments'], expected);
      expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, expected);
      final choice = find.text(place == 'arrived' ? 'وصلت اليوم' : label).first;
      expect(choice.hitTestable(), findsOneWidget);
      final rect = tester.getRect(choice);
      expect(rect.left, greaterThanOrEqualTo(0));
      expect(rect.right, lessThanOrEqualTo(360));
      await tester.enterText(find.byType(TextField), 'مريم');
      await tester.pumpAndSettle(const Duration(milliseconds: 400));
      expect(server.queries['GET /shipments'], {'view': view, 'q': 'مريم'});
    });
  }

  testWidgets('الرصيد يختفي من البطاقة وقارئ الشاشة ولا تختفي أدوات الحساب عند التمرير', (
    tester,
  ) async {
    await open(tester);
    const amount = '2,150,000';
    expect(find.text(amount), findsOneWidget);
    await tester.ensureVisible(find.byTooltip('أخفِ المبلغ'));
    await tester.tap(find.byTooltip('أخفِ المبلغ'));
    await tester.pumpAndSettle();
    expect(find.text(amount), findsNothing);
    expect(find.bySemanticsLabel(RegExp('2,150,000')), findsNothing);
    expect(find.text('المزيد').hitTestable(), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('إنشاء شحنة من الاختصار والعودة من دون حفظ', (tester) async {
    final server = await open(tester);
    await tester.tap(find.text('طلب جديد'));
    await tester.pumpAndSettle();
    expect(find.text('هاتف الزبون'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع').last);
    await tester.pumpAndSettle();
    expect(find.text('أين طلباتك الآن'), findsOneWidget);
    expect(server.allTo('POST /shipments'), isEmpty);
  });
}
