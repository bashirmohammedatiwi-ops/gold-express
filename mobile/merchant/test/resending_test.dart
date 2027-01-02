import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

/// رسالة وصلت السيرفر وضاع جوابها في الطريق: إعادتها لا تكتبها مرتين
void main() {
  setUp(startEmptyPhone);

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

  Future<void> write(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField), text);
    await tester.pump();
  }

  Json service() => me(job: 'customer_service', powers: const []);
  Json line(int id, String kind, String note) => {
    ...{'id': id, 'at': '2026-12-26T08:00:00Z', 'kind': kind, 'byName': null, 'note': note},
  };
  List<dynamic> first() => ticket()['lines'] as List<dynamic>;

  Future<void> openTicket(WidgetTester tester, FakeServer server) async {
    await open(tester, server);
    await tap(tester, 'المزيد');
    await tap(tester, 'المساعدة');
    await tap(tester, 'أين طلبي');
  }

  testWidgets('رد ضاع جوابه ولم نر أنه وصل: يُعاد بآخر سطر رآه حين كتبه', (tester) async {
    var tries = 0;
    var now = ticket();
    final server = FakeServer({
      'GET /me': (_) => service(),
      'GET /tickets': (_) => page([now]),
      'GET /tickets/31': (_) => now,
      'POST /tickets/31/steps': (_) =>
          ++tries == 1 ? throw http.ClientException('no network') : now,
    });
    await openTicket(tester, server);
    await write(tester, 'نعم');
    await tester.tap(find.byTooltip('أرسل'));
    // كتبنا له قبل أن يعيد
    now = ticket(
      over: {
        'lines': [...first(), line(4, 'ask', 'وهل العنوان صحيح؟')],
      },
    );
    await tester.pumpAndSettle();
    expect(find.text('وهل العنوان صحيح؟'), findsOneWidget);
    await tester.tap(find.byTooltip('أرسل'));
    await tester.pumpAndSettle();
    expect([for (final said in server.allTo('POST /tickets/31/steps')) said['sawLine']], [1, 1]);
    // رأى سؤالنا ثم قال الكلمة نفسها جواباً عنه
    await write(tester, 'نعم');
    await tester.tap(find.byTooltip('أرسل'));
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /tickets/31/steps')['sawLine'], 4);
  });

  testWidgets('رد ضاع جوابه ثم ظهر في المحادثة: تفرغ الخانة، فلا يرسله ثانية', (tester) async {
    var now = ticket();
    final server = FakeServer({
      'GET /me': (_) => service(),
      'GET /tickets': (_) => page([now]),
      'GET /tickets/31': (_) => now,
      'POST /tickets/31/steps': (body) {
        now = ticket(
          over: {
            'lines': [...first(), line(2, 'answer', body['note'] as String)],
          },
        );
        throw http.ClientException('no network');
      },
    });
    await openTicket(tester, server);
    await write(tester, 'هذا هو العنوان');
    await tester.tap(find.byTooltip('أرسل'));
    await tester.pumpAndSettle();
    expect(find.text('هذا هو العنوان'), findsOneWidget);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
    expect(find.textContaining('تعذر الاتصال'), findsNothing);
  });

  testWidgets('شكوى ضاع جوابها ثم تغيّر الطلب أو أُغلقت الشاشة: تُعاد برقمها نفسه', (tester) async {
    var tries = 0;
    var changedAt = '2026-12-26T07:00:00Z';
    final server = FakeServer({
      'GET /me': (_) => service(),
      'GET /shipments/260000001': (_) =>
          pickedUp(over: {'courierName': 'كرار عادل', 'statusChangedAt': changedAt}),
      'POST /tickets': (_) => ++tries == 1
          ? throw http.ClientException('no network')
          : {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await tap(tester, 'الطلبات');
    await tap(tester, 'مريم حسن');
    Future<void> complain() async {
      await tap(tester, 'عندي مشكلة في هذا الطلب');
      await tap(tester, 'شكوى على شخص');
      await write(tester, 'تأخر ولم يرد');
      await tap(tester, 'أرسل الشكوى');
    }

    await complain();
    expect(find.textContaining('تعذر الاتصال'), findsOneWidget);
    changedAt = '2026-12-26T08:00:00Z';
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await complain();
    // تحرك الطلب، فبدأت الشاشة من جديد ليراجع ما كتبه
    await write(tester, 'تأخر ولم يرد');
    await tap(tester, 'أرسل الشكوى');
    final ids = {for (final sent in server.allTo('POST /tickets')) sent['requestId']};
    expect(server.allTo('POST /tickets'), hasLength(2));
    expect(ids, hasLength(1));
  });

  testWidgets('شكوى ضاع جوابها ثم أُغلق التطبيق: تُعاد برقمها نفسه، والتي بعدها برقم جديد', (
    tester,
  ) async {
    var tries = 0;
    final server = FakeServer({
      'GET /me': (_) => service(),
      'GET /shipments/260000001': (_) => pickedUp(),
      'POST /tickets': (_) => ++tries == 1
          ? throw http.ClientException('no network')
          : {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
    });
    Future<void> complain() async {
      await open(tester, server);
      await tap(tester, 'الطلبات');
      await tap(tester, 'مريم حسن');
      await tap(tester, 'عندي مشكلة في هذا الطلب');
      await tap(tester, 'شكوى على شخص');
      await write(tester, 'تأخر ولم يرد');
      await tap(tester, 'أرسل الشكوى');
      // أندرويد أغلقه، فلا يبقى إلا ما كُتب في الهاتف
      await tester.pumpWidget(const SizedBox());
      await tester.pumpAndSettle();
    }

    for (var i = 0; i < 3; i++) {
      await complain();
    }
    final ids = [for (final sent in server.allTo('POST /tickets')) sent['requestId']];
    expect(ids, hasLength(3));
    expect(ids[1], ids[0]);
    expect(ids[2], isNot(ids[0]));
  });

  testWidgets('قال السيرفر إن الأولى وصلت وهذه غيرها: التي بعدها برقم جديد', (tester) async {
    var tries = 0;
    final server = FakeServer({
      'GET /me': (_) => service(),
      'GET /shipments/260000001': (_) => pickedUp(),
      'POST /tickets': (_) => switch (++tries) {
        1 => throw http.ClientException('no network'),
        2 => const Refusal(409, 'request_reused', 'وصلت رسالتك الأولى'),
        _ => {'isNew': true, 'ticket': ticket()},
      },
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await tap(tester, 'الطلبات');
    await tap(tester, 'مريم حسن');
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    await tap(tester, 'شكوى على شخص');
    await write(tester, 'تأخر ولم يرد');
    await tap(tester, 'أرسل الشكوى');
    await write(tester, 'تأخر ساعتين ولم يرد');
    await tap(tester, 'أرسل الشكوى');
    expect(find.text('وصلت رسالتك الأولى'), findsOneWidget);
    await tap(tester, 'أرسل الشكوى');
    final ids = [for (final sent in server.allTo('POST /tickets')) sent['requestId']];
    expect(ids, hasLength(3));
    expect(ids[1], ids[0]);
    expect(ids[2], isNot(ids[0]));
  });
}
