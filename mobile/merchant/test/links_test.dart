import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> openAt(WidgetTester tester, String link, FakeServer server) async {
    tester.platformDispatcher.defaultRouteNameTestValue = link;
    addTearDown(tester.platformDispatcher.clearDefaultRouteNameTestValue);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  testWidgets('فُتح التطبيق من رابط طلب: يرى الطلب نفسه، لا الرئيسية', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await openAt(tester, '/orders/260000001', server);
    expect(find.textContaining('قرب جامع الرشيد'), findsWidgets);
    expect(find.text('أين طلباتك الآن'), findsNothing);
  });

  testWidgets('رابط قسم ليس من عمله: ينتهي عند أول شاشة في عمله', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: const []),
      'GET /shipments': (_) => page(const []),
    });
    await openAt(tester, '/money', server);
    expect(find.text('المال'), findsNothing);
    expect(find.text('الطلبات'), findsWidgets);
  });
}
