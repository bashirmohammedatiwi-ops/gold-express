import 'package:dahab_kit/dahab_kit.dart';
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

  Future<void> search(WidgetTester tester, String query) async {
    await tester.enterText(find.byType(TextField), query);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(360, 780)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tap(tester, 'كلها');
    expect(find.text('كل الكشوف'), findsOneWidget);
  }

  Json accountant({bool download = true}) => me(
    job: 'accountant',
    powers: ['money.use', 'fee.read', if (download) 'exports.download'],
  );

  Json paid(int id, int amount, String receiver) => payout(
    id: id,
    status: 'paid',
    over: {
      'amount': amount,
      'receiverName': receiver,
      'paidAt': '2026-12-25T09:00:00Z',
    },
  );

  testWidgets(
    'البحث في المحمّل فقط ويتبع الكشوف الأقدم ولو خلت النتائج أولاً',
    (tester) async {
      late final FakeServer server;
      server = FakeServer({
        'GET /me': (_) => accountant(),
        'GET /payouts': (_) =>
            server.queries['GET /payouts']?['cursor'] == '118'
            ? page([paid(107, 35000, 'آمال حسن')])
            : {
                'items': [
                  paid(122, 45000, 'رنا سعد'),
                  payout(id: 118, status: 'rejected'),
                ],
                'nextCursor': 118,
              },
      });
      await open(tester, server);
      expect(find.textContaining('الكشوف المحمّلة فقط'), findsOneWidget);
      expect(find.text('النتائج 2 من 2'), findsOneWidget);
      await search(tester, '١٠٧');
      expect(find.text('لا كشف مطابق في الكشوف المحمّلة'), findsOneWidget);
      expect(find.text('المدفوع في النتائج (د.ع)'), findsNothing);
      expect(find.text('التنزيل يشمل كل الكشوف دون تصفية.'), findsOneWidget);
      await tap(tester, 'عرض الأقدم');
      expect(server.queries['GET /payouts'], {'cursor': '118'});
      expect(find.text('كشف 107'), findsOneWidget);
      expect(find.text('كشف 122'), findsNothing);
      expect(find.text('عرض الأقدم'), findsNothing);
      expect(find.text('النتائج 1 من 3'), findsOneWidget);
      await search(tester, 'امال');
      expect(find.text('كشف 107'), findsOneWidget);
      await search(tester, '');
      expect(find.text('80,000'), findsOneWidget);
      await tap(tester, 'مدفوع');
      expect(find.text('النتائج 2 من 3'), findsOneWidget);
      expect(find.text('كشف 118'), findsNothing);
      expect(find.text('80,000'), findsOneWidget);
    },
  );

  testWidgets('المتوقف لا يدخل مع الجاري ولا يظهر التنزيل لمن لا يملكه', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => accountant(download: false),
      'GET /payouts': (_) => page([
        payout(id: 22, over: {'ownerBy': '2026-12-28T15:00:00Z'}),
        payout(id: 21, status: 'approved'),
        payout(id: 20, status: 'cancelled'),
      ]),
    });
    await open(tester, server);
    await tap(tester, 'قيد التنفيذ');
    expect(find.text('كشف 21'), findsOneWidget);
    expect(find.text('كشف 22'), findsNothing);
    expect(find.text('كشف 20'), findsNothing);
    await tap(tester, 'متوقف');
    expect(find.text('كشف 22'), findsOneWidget);
    expect(find.text('كشف 21'), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    expect(find.textContaining('التنزيل يشمل'), findsNothing);
    expect(find.text('المدفوع في النتائج (د.ع)'), findsNothing);
  });
}
