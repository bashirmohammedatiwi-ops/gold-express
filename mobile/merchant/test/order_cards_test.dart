import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/shipments/order_row.dart';

import 'fake_server.dart';

Future<void> _open(
  WidgetTester tester,
  FakeServer server, {
  Brightness brightness = Brightness.light,
  double scale = 1,
}) async {
  tester.view
    ..physicalSize = const Size(360, 800)
    ..devicePixelRatio = 1;
  tester.platformDispatcher
    ..platformBrightnessTestValue = brightness
    ..textScaleFactorTestValue = scale;
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(server.app);
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

FakeServer _server(List<Json> rows) => FakeServer({
  'GET /me': (_) => me(job: 'viewer', powers: const []),
  'GET /shipments': (_) => page(rows),
});

void main() {
  setUp(startEmptyPhone);

  for (final (brightness, scale) in [(Brightness.dark, 1.0), (Brightness.light, 1.3)]) {
    testWidgets('بطاقة الشحنة على عرض 360، $brightness وخط $scale', (tester) async {
      final server = _server([
        shipment(
          over: {
            'reference': 'R-55',
            'fragile': true,
            'parcelSize': 'large',
            'parcel': {'order': '260000000', 'no': 2, 'of': 3},
            'title': 'خرجت للتوصيل',
            'tone': 'moving',
            'courierName': 'حسين علي',
            'place': 'courier',
            'stage': 'courier',
            'recipientName': 'مريم حسن عبد الله',
            'codAmount': 1250000,
          },
        ),
      ]);
      await _open(tester, server, brightness: brightness, scale: scale);
      final card = find.byType(OrderCard);
      expect(Theme.of(tester.element(card)).brightness, brightness);
      expect(tester.getSize(card).width, lessThanOrEqualTo(360));
      expect(find.textContaining('260000001 · وصل R-55'), findsOneWidget);
      expect(find.text('الطرد 2 من 3 · كبير · قابل للكسر'), findsOneWidget);
      expect(find.text('خرج به حسين علي إلى الزبون'), findsOneWidget);
      expect(find.text('1,250,000'), findsOneWidget);
      final phone = find.byTooltip('اتصل بالزبون ${formatPhone('07705550121')}');
      expect(tester.getSize(phone).height, greaterThanOrEqualTo(48));
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets('الراجع لا يعد بتحصيل ولا يظهر اختصار الاتصال، وله لون الراجع', (tester) async {
    await _open(
      tester,
      _server([
        shipment(
          over: {
            'place': 'back',
            'title': 'راجعة إليك',
            'tone': 'returning',
            'stage': null,
            'oldNumber': '123456',
          },
        ),
      ]),
      brightness: Brightness.dark,
    );
    expect(find.textContaining('القديم 123456'), findsOneWidget);
    expect(find.byIcon(LucideIcons.phone), findsNothing);
    final where = tester.widget<Text>(find.textContaining('راجع إليك'));
    expect(where.style?.color, Palette.night.back);
  });

  testWidgets('الشحنة المدفوعة لا تعرض طلب تحصيل ولا اتصالاً برقم محجوب', (tester) async {
    await _open(
      tester,
      _server([
        shipment(over: {'codAmount': 0, 'recipientPhone': '0770••••012', 'reference': '260000001'}),
      ]),
    );
    expect(find.text('مدفوع'), findsOneWidget);
    expect(find.byIcon(LucideIcons.phone), findsNothing);
    // رقم وصله هو رقم الطلب، فلا يُكتب مرتين
    expect(find.textContaining('وصل 260000001'), findsNothing);
  });

  testWidgets('باقي التسليم الجزئي يرجع بلا مبلغ، فلا يُكتب عليه «مدفوع»', (tester) async {
    await _open(
      tester,
      _server([
        shipment(over: {'codAmount': 0, 'place': 'back', 'title': 'راجعة إليك', 'stage': null}),
      ]),
    );
    expect(find.textContaining('راجع إليك'), findsOneWidget);
    expect(find.text('مدفوع'), findsNothing);
  });

  testWidgets('القائمة والبحث لا يبنيان خمسين بطاقة دفعة واحدة', (tester) async {
    final server = _server([
      for (var i = 0; i < 50; i++)
        shipment(number: '${260000000 + i}', over: {'recipientName': 'اختبار $i'}),
    ]);
    await _open(tester, server);
    void check() {
      expect(find.text('اختبار 0'), findsOneWidget);
      expect(find.text('اختبار 49'), findsNothing);
      expect(find.byType(OrderCard).evaluate().length, lessThan(10));
    }

    check();
    await tester.enterText(find.byType(TextField), 'اختبار');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    check();
    expect(server.queries['GET /shipments']?['q'], 'اختبار');
  });

  testWidgets('عند التمرير في خمسة آلاف شحنة يبقى عدد البطاقات المعروضة محدوداً', (tester) async {
    await tester.runAsync(loadFonts);
    final server = _server([
      for (var i = 0; i < 5000; i++)
        shipment(
          number: '${260000000 + i}',
          over: {'recipientName': 'علي كريم', 'codAmount': 45000},
        ),
    ]);
    await _open(tester, server);
    final cards = find.byType(OrderCard);
    expect(cards.evaluate().length, inInclusiveRange(1, 12));
    expect(find.textContaining('260000000 · '), findsOneWidget);
    await tester.drag(find.byType(CustomScrollView).first, const Offset(0, -540));
    await tester.pumpAndSettle();
    expect(find.textContaining('260000000 · '), findsNothing);
    expect(cards.evaluate().length, inInclusiveRange(1, 12));
  });

  testWidgets('يفتح البحث شحنة المخزن باسم الزبون وقارئ الشاشة يصف الحالة والاسم معاً', (
    tester,
  ) async {
    final server = _server([
      shipment(
        over: {
          'recipientName': 'لمى سعد',
          'title': 'في المخزن',
          'stage': 'stored',
          'place': 'company',
        },
      ),
    ]);
    await _open(tester, server);
    await tester.enterText(find.byType(TextField), 'لمى سعد');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    final card = find.bySemanticsLabel(RegExp(r'^(?=.*لمى سعد)(?=.*في مخزننا)', dotAll: true));
    expect(card, findsOneWidget);
    expect(server.queries['GET /shipments']?['q'], 'لمى سعد');
    expect(find.bySemanticsLabel('اسم الزبون أو هاتفه أو رقم الوصل'), findsOneWidget);
  });

  testWidgets('عكس ترتيب المبلغ من القائمة يحافظ على المحافظة', (tester) async {
    final server = _server([shipment()]);
    await _open(tester, server);
    await _tap(tester, find.text('صفِّ'));
    await _tap(tester, find.text('البصرة'));
    await _tap(tester, find.text('المبلغ'));
    await _tap(tester, find.text('اعرض الطلبات'));
    expect(server.queries['GET /shipments']?['order'], 'asc');
    await _tap(tester, find.byTooltip('اعكس الترتيب'));
    expect(server.queries['GET /shipments'], {
      'view': 'running',
      'place': 'yours',
      'governorate': 'basra',
      'sort': 'codAmount',
      'order': 'desc',
    });
  });
}
