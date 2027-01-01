import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

Json line(int id, String number, int amount) => {
  ...{'id': id, 'at': '2026-12-15T09:00:00Z', 'kind': 'opening', 'number': number, 'note': null},
  ...{'merchantId': 9, 'merchantName': null, 'recipientName': null},
  ...{'cash': 0, 'fee': 0, 'amount': amount, 'place': 'held'},
};

Json opening({Json over = const {}, List<Json> requests = const []}) => {
  'statement': {
    ...{'openedAt': '2026-12-26T18:00:00Z', 'branchName': 'فرع النجف', 'balance': 160000},
    ...{'correctedBy': 0, 'lineCount': 2, 'shipmentCount': 1, 'isConfirmed': true},
    ...{'answer': null, 'answeredByName': null, 'objections': <Json>[]},
    'objectUntil': DateTime.now().add(const Duration(days: 20)).toUtc().toIso8601String(),
    ...over,
  },
  'requests': requests,
};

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

  Future<void> write(WidgetTester tester, String label, String text) async {
    final field = find.descendant(
      of: find.widgetWithText(AppField, label),
      matching: find.byType(TextField),
    );
    await tester.enterText(field, text);
    await tester.pumpAndSettle();
  }

  final lines = page([line(1, 'P-1', 200000), line(2, 'أجور راجع', -40000)]);

  testWidgets('العين تخفي رصيد الانتقال والطلب العاجل من الرئيسية ومن قارئ الشاشة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /opening': (_) => opening(),
      'GET /amounts': (_) => [amountAsk()],
      'GET /money': (_) => money(
        over: {
          'open': payout(over: {'amount': 721000, 'ownerBy': '2026-12-31T07:00:00Z'}),
        },
      ),
    });
    await open(tester, server);
    expect(find.text('وافق'), findsOneWidget);
    expect(find.textContaining('721,000'), findsWidgets);
    await tester.ensureVisible(find.byTooltip('أخفِ المبلغ'));
    await tester.tap(find.byTooltip('أخفِ المبلغ'));
    await tester.pumpAndSettle();
    expect(find.text('المندوب ينتظر قرارك بشأن المبلغ'), findsOneWidget);
    expect(find.text('وافق'), findsNothing);
    expect(find.textContaining('721,000'), findsNothing);
    for (final value in ['160,000', '721,000', '45,000', '40,000']) {
      expect(find.textContaining(value), findsNothing);
      expect(find.bySemanticsLabel(RegExp(value)), findsNothing);
    }
    await tap(tester, 'أظهر المبالغ للمراجعة');
    expect(find.textContaining('160,000'), findsWidgets);
    expect(find.text('وافق'), findsOneWidget);
  });

  testWidgets('يجد كشفه القديم في الرئيسية ويوافق عليه', (tester) async {
    Json now = opening();
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /opening': (_) => now,
      'GET /dues': (_) => lines,
      'POST /opening/answer': (_) =>
          now = opening(over: {'answer': 'agreed', 'answeredByName': 'ليان سعد'}),
    });
    await open(tester, server);
    expect(find.text('رصيدك من النظام القديم: 160,000'), findsOneWidget);
    await tap(tester, 'افتح كشفك القديم');
    expect(server.queries['GET /dues'], {'kind': 'opening'});
    await tap(tester, 'أوافق على 160,000');
    expect(server.lastTo('POST /opening/answer'), {'answer': 'agreed'});
    expect(find.textContaining('جاهزاً للدفع'), findsOneWidget);
    expect(find.text('أوافق على 160,000'), findsNothing);
  });

  testWidgets('يعترض على خصم وعلى شحنة ليست في كشفه، ويرسلهما معاً', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /opening': (_) => opening(),
      'GET /dues': (_) => lines,
      'POST /opening/answer': (_) => const Refusal(422, 'invalid', 'راجع ما كتبته', {
        'objections.1': '«N-9» بين طلباتك برقم 1000000017',
      }),
    });
    await open(tester, server);
    await tap(tester, 'افتح كشفك القديم');
    await tap(tester, 'أجور راجع');
    expect(find.text('كتبنا أن عليك 40,000.'), findsOneWidget);
    await write(tester, 'كم عليك فعلاً؟', '10000');
    await write(tester, 'كيف تعرف ذلك؟', 'رجعت واحدة فقط');
    await tap(tester, 'أضفه إلى اعتراضي');
    expect(find.textContaining('تقول إن الصحيح 10,000'), findsOneWidget);

    await tap(tester, 'لي طلب ليس هنا');
    await write(tester, 'رقمه على ملصقه أو وصله القديم', 'N-9');
    await write(tester, 'كم لك فعلاً؟', '55000');
    await write(tester, 'كيف تعرف ذلك؟', 'عندي وصلها');
    await tap(tester, 'أضفه إلى اعتراضي');
    await tap(tester, 'أرسل اعتراضاتك (2)');
    expect(server.lastTo('POST /opening/answer'), {
      'answer': 'objected',
      'objections': [
        {'dueId': 2, 'oldNumber': null, 'said': -10000, 'note': 'رجعت واحدة فقط'},
        {'dueId': null, 'oldNumber': 'N-9', 'said': 55000, 'note': 'عندي وصلها'},
      ],
    });
    // يبقى ما كتبه، ويعرف أي سطر رُفض
    expect(find.text('«N-9» بين طلباتك برقم 1000000017'), findsOneWidget);
    expect(find.text('أرسل اعتراضاتك (2)'), findsOneWidget);
  });

  testWidgets('تصحيح ينقص رصيده ينتظر جوابه، واعتراضه القديم معه نتيجته', (tester) async {
    Json now = opening(
      over: {
        'answer': 'objected',
        'answeredByName': 'ليان سعد',
        'objections': [
          {
            'id': 1,
            'dueId': 1,
            'label': 'P-1',
            'written': 200000,
            'said': 250000,
            'accepted': 30000,
          },
          {
            'id': 2,
            'dueId': null,
            'label': 'N-9',
            'written': null,
            'said': 55000,
            'accepted': null,
          },
        ],
      },
      requests: [
        {'id': 7, 'amount': -20000, 'reason': 'سطر كُتب مرتين', 'shipment': null},
      ],
    );
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /opening': (_) => now,
      'GET /dues': (_) => lines,
      'POST /opening/requests/7': (_) =>
          now = opening(over: {'answer': 'objected', 'correctedBy': -20000}),
    });
    await open(tester, server);
    await tap(tester, 'افتح كشفك القديم');
    expect(find.text('نريد أن ننقص 20,000 من رصيدك'), findsOneWidget);
    expect(find.text('صار 230,000'), findsOneWidget);
    expect(find.text('إذا وافقت يصير رصيدك القديم 140,000.'), findsOneWidget);
    expect(find.textContaining('والباقي بعد أن نراجعه'), findsOneWidget);
    expect(find.text('نراجعه'), findsOneWidget);
    // السطر المعترض عليه لا يُعترض عليه ثانية
    await tester.tap(find.text('P-1').last, warnIfMissed: false);
    await tester.pumpAndSettle();
    expect(find.text('أضفه إلى اعتراضي'), findsNothing);
    await tap(tester, 'لا أوافق');
    expect(server.lastTo('POST /opening/requests/7'), {'agree': false});
    expect(find.text('نريد أن ننقص 20,000 من رصيدك'), findsNothing);
    expect(find.text('140,000'), findsOneWidget);
    expect(find.textContaining('كان يوم النقل لك 160,000'), findsOneWidget);
  });

  testWidgets('محاسب المتجر لا يُسأل عن الرصيد القديم', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'accountant', powers: const ['money.use', 'fee.read']),
    });
    await open(tester, server);
    expect(server.received.where((one) => one.$1 == 'GET /opening'), isEmpty);
  });
}
