import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/report_period.dart';

import 'fake_server.dart';

Future<void> _tap(WidgetTester tester, Finder finder) async {
  final target = finder.last;
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> _start(WidgetTester tester, FakeServer server) async {
  tester.view
    ..physicalSize = const Size(320, 700)
    ..devicePixelRatio = 1;
  tester.platformDispatcher
    ..platformBrightnessTestValue = Brightness.dark
    ..textScaleFactorTestValue = 1.6;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  await tester.runAsync(loadFonts);
  await tester.pumpWidget(server.app);
  await tester.pumpAndSettle();
}

void main() {
  setUp(startEmptyPhone);

  testWidgets('حركات الرصيد تحفظ إشارة الدين ولا تمنح المحاسب تقرير الشحنات', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'accountant', powers: const ['money.use', 'fee.read']),
      'GET /money': (_) =>
          money(over: {'available': 0, 'waiting': 0, 'owes': 45000, 'due': -45000}),
      'GET /dues': (_) => page([
        {
          'id': 5,
          'at': '2026-12-25T09:00:00Z',
          'kind': 'delivery_cancelled',
          'number': '260000001',
          'merchantId': 9,
          'recipientName': 'مريم حسن',
          'cash': 0,
          'fee': 0,
          'amount': -45000,
          'place': 'available',
        },
      ]),
    });
    await _start(tester, server);
    expect(find.text('اطلب المبلغ'), findsNothing);
    expect(find.text('عليك'), findsOneWidget);
    expect(find.text('التقارير'), findsNothing);
    expect(server.allTo('GET /dues'), isEmpty);
    await _tap(tester, find.text('عليك'));
    expect(server.queries['GET /dues'], {'place': 'available'});
    expect(find.text('-45,000'), findsNWidgets(2));
    expect(find.text('مريم حسن'), findsOneWidget);
    await _tap(tester, find.byTooltip('إخفاء المبالغ'));
    expect(find.text('المبالغ مخفية'), findsOneWidget);
    expect(find.textContaining('45,000'), findsNothing);
    expect(find.bySemanticsLabel(RegExp('45,000')), findsNothing);
    await _tap(tester, find.byTooltip('رجوع'));
    expect(find.text('المبالغ مخفية'), findsOneWidget);
    expect(find.textContaining('45,000', skipOffstage: false), findsNothing);
    expect(find.text('مريم حسن', skipOffstage: false), findsNothing);
    expect(server.allTo('GET /report'), isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('فترة سريعة تحفظ المتجر وتمنع فتح تفاصيل مالية عند الإخفاء', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /report': (_) => {
        'created': 4,
        'arrived': 3,
        'returned': 1,
        'running': 0,
        'cancelled': 0,
        'lost': 0,
        'arrivedPerHundred': 75,
        'collected': 84000,
        'fees': 12000,
        'net': 72000,
        'governorates': <Json>[],
        'stores': <Json>[],
        'channels': <Json>[],
        'reasons': <Json>[],
      },
    });
    await _start(tester, server);
    await _tap(tester, find.text('المزيد'));
    await _tap(tester, find.text('التقارير'));
    await _tap(tester, find.textContaining('تاريخ الإضافة ·'));
    await _tap(tester, find.text('الكرادة'));
    await _tap(tester, find.text('اعرض التقرير'));
    await _tap(tester, find.text('90 يوماً'));
    final day = iraqDay(DateTime.now());
    final from = addDays(day, -89);
    expect(server.queries['GET /report'], {'storeId': '1', 'from': from, 'to': day});
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, {
      'storeId': 1,
      'from': from,
      'to': day,
    });
    expect(find.text('72,000 د.ع'), findsOneWidget);
    await _tap(tester, find.byTooltip('إخفاء المبالغ'));
    expect(find.textContaining('72,000'), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    final before = server.allTo('GET /shipments').length;
    await _tap(tester, find.text('وصلت'));
    expect(server.allTo('GET /shipments'), hasLength(before));
    await _tap(tester, find.byTooltip('إظهار المبالغ'));
    await _tap(tester, find.text('وصلت'));
    expect(server.queries['GET /shipments'], {
      'storeId': '1',
      'from': from,
      'to': day,
      'mark': 'created',
      'place': 'arrived',
    });
    expect(tester.takeException(), isNull);
  });
}
