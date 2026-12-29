import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/money/wallet_privacy.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';

Future<void> _tap(WidgetTester tester, Finder finder) async {
  final target = finder.last;
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> _start(WidgetTester tester, FakeServer server, {bool narrow = false}) async {
  tester.view
    ..physicalSize = narrow ? const Size(320, 640) : const Size(360, 900)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  if (narrow) {
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.6;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
  }
  await tester.pumpWidget(server.app);
  await tester.pumpAndSettle();
}

Json _accountant() =>
    me(job: 'accountant', powers: const ['money.use', 'fee.read', 'exports.download']);

Json _paid(int id, int amount) => payout(
  id: id,
  status: 'paid',
  over: {'amount': amount, 'receiverName': 'ليان سعد', 'paidAt': '2026-12-25T09:00:00Z'},
);

void main() {
  setUp(startEmptyPhone);

  test('إخفاء مؤقت لكل عضوية ولا يبقى بعد تبديل مكان العمل أو الخروج', () {
    var member = 1;
    final container = ProviderContainer(
      overrides: [workplaceProvider.overrideWith((ref) => member)],
    );
    addTearDown(container.dispose);
    expect(container.read(walletHiddenProvider), isFalse);
    container.read(walletHiddenProvider.notifier).toggle();
    expect(container.read(walletHiddenProvider), isTrue);
    member = 2;
    container.invalidate(workplaceProvider);
    expect(container.read(walletHiddenProvider), isFalse);
  });

  testWidgets('إخفاء مالي يحجب الزر والتنزيل والكشوف والنص المقروء على 320 ليلاً', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => _accountant(),
      'GET /money': (_) => money(
        over: {
          'destination': {
            'method': 'at_branch',
            'receivers': ['ليان سعد'],
            'heldUntil': null,
            'waiting': null,
          },
        },
      ),
      'GET /payouts': (_) => page([_paid(118, 42000)]),
    });
    await _start(tester, server, narrow: true);
    expect(find.text('اسحب 2,150,000'), findsOneWidget);
    expect(find.text('كشف 118'), findsOneWidget);
    expect(find.byType(DownloadAction), findsOneWidget);
    await _tap(tester, find.byTooltip('إخفاء المبالغ'));
    expect(find.text('المبالغ مخفية'), findsOneWidget);
    expect(find.textContaining('2,150,000', skipOffstage: false), findsNothing);
    expect(find.textContaining('2,770,000', skipOffstage: false), findsNothing);
    expect(find.text('كشف 118', skipOffstage: false), findsNothing);
    expect(find.bySemanticsLabel(RegExp('42,000|كشف 118|2,150,000')), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    await _tap(tester, find.byTooltip('إظهار المبالغ'));
    expect(find.text('اسحب 2,150,000'), findsOneWidget);
    expect(find.text('كشف 118'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('المبلغ الدقيق بالأرقام العربية، والملغى لا يدخل في إجمالي المدفوع', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => _accountant(),
      'GET /payouts': (_) => page([
        _paid(102, 25000),
        _paid(101, 5000),
        payout(id: 99, status: 'cancelled', over: {'amount': 25000}),
        payout(id: 98, status: 'approved', over: {'amount': 80000}),
      ]),
    });
    await _start(tester, server);
    await _tap(tester, find.text('كلها'));
    expect(find.text('30,000'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '٢٥٬٠٠٠');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.text('النتائج 2 من 4'), findsOneWidget);
    await _tap(tester, find.text('ملغى'));
    expect(find.text('كشف 99'), findsOneWidget);
    expect(find.text('المدفوع في النتائج (د.ع)'), findsNothing);
    await _tap(tester, find.text('مسح التصفية'));
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
    expect(find.text('النتائج 4 من 4'), findsOneWidget);
    expect(find.text('30,000'), findsOneWidget);
    await _tap(tester, find.text('قيد التنفيذ'));
    expect(find.text('كشف 98'), findsOneWidget);
    expect(find.text('كشف 99'), findsNothing);
    await _tap(tester, find.byTooltip('إخفاء المبالغ'));
    expect(find.byType(TextField), findsNothing);
    expect(find.text('كشف 98'), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    await _tap(tester, find.byTooltip('إظهار المبالغ'));
    expect(find.text('النتائج 4 من 4'), findsOneWidget);
  });

  testWidgets('إخفاء تفاصيل الكشف لا يترك اسم المستلم أو مبالغ الشحنة أو وسيلة تنزيل', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => _accountant(),
      'GET /payouts': (_) => page([_paid(118, 45000)]),
      'GET /payouts/118': (_) => _paid(118, 45000),
      'GET /dues': (_) => page([]),
    });
    await _start(tester, server, narrow: true);
    await _tap(tester, find.text('كشف 118'));
    expect(find.textContaining('استلمه ليان سعد'), findsOneWidget);
    await _tap(tester, find.byTooltip('إخفاء المبالغ'));
    expect(find.textContaining('ليان سعد'), findsNothing);
    expect(find.textContaining('45,000'), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    await _tap(tester, find.byTooltip('رجوع'));
    expect(find.text('المبالغ مخفية'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
