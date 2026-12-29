import 'package:courier/stop/customer_links.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

void main() {
  CourierStop of([Json over = const {}]) => CourierStop.fromJson(stop('1', 'سارة', over: over));

  test('الخريطة تفتح على موقعه إذا أرسله، وإلا على عنوانه المكتوب', () {
    expect(mapTo(of()).queryParameters['query'], 'قرب جامع السلام، حي السعد، النجف');
    final placed = of({
      'customerPlace': {'lat': 32.012, 'lng': 44.33, 'accuracy': 12},
    });
    expect(mapTo(placed).queryParameters['query'], '32.012,44.33');
  });

  test('رسالة واتساب إلى رقمه الدولي وفيها رابط صفحته', () {
    final link = whatsAppTo(of());
    expect(link.path, '/9647705550121');
    expect(link.queryParameters['text'], contains('https://dahab.test/t/abc'));
  });

  testWidgets('شاشة التوصيل تقول إن الطرد واحد من طلب', (tester) async {
    await openDay(
      tester,
      day([
        stop(
          '1',
          'سارة',
          over: {
            'parcel': {'order': '1', 'no': 2, 'of': 3},
          },
        ),
      ]),
    );
    await tester.tap(find.text('سارة'));
    await tester.pumpAndSettle();
    expect(find.text('طرد 2 من 3 من طلب واحد'), findsOneWidget);
  });

  testWidgets('شاشة التوصيل تقول إن موقعه وصل', (tester) async {
    await openDay(
      tester,
      day([
        stop(
          '1',
          'سارة',
          over: {
            'customerPlace': {'lat': 32, 'lng': 44, 'accuracy': 9},
          },
        ),
      ]),
    );
    await tester.tap(find.text('سارة'));
    await tester.pumpAndSettle();
    expect(find.text('أرسل موقعه، والخريطة تفتح عليه'), findsOneWidget);
  });
}
