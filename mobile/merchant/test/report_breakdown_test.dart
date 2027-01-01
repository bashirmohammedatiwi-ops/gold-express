import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/report_breakdown.dart';

import 'fake_server.dart';

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder.last);
  await tester.pumpAndSettle();
  await tester.tap(finder.last);
  await tester.pumpAndSettle();
}

Json _data() => {
  'created': 76,
  'arrived': 13,
  'returned': 8,
  'running': 55,
  'cancelled': 0,
  'lost': 0,
  'arrivedPerHundred': 62,
  'collected': 130000,
  'fees': 13000,
  'net': 117000,
  'governorates': [
    {'governorate': 'basra', 'created': 76, 'arrived': 13, 'returned': 8},
  ],
  'stores': [
    {'storeId': 1, 'storeName': 'الكرادة', 'created': 76, 'arrived': 13, 'returned': 8},
  ],
  'channels': <Json>[
    for (var i = 1; i <= 8; i++)
      {
        'channelId': i,
        'channelName': i == 8 ? 'إعلانات' : 'متجر $i',
        'storeName': 'الكرادة',
        'created': 14 - i,
        'arrived': i == 8 ? 6 : 1,
        'returned': i == 8 ? 0 : (i == 1 ? 2 : 1),
        'pieces': 14 - i,
        'collected': i == 8 ? 60000 : 10000,
      },
  ],
  'reasons': <Json>[],
};

void main() {
  setUp(startEmptyPhone);
  test('بحث باسم القناة والمتجر بالأرقام العربية ودون ترتيب الكلمات', () {
    expect(reportMatches('كراده ٢ اعلان', 'إعْلان 2', 'الكرادة'), isTrue);
    expect(reportMatches('3 اعلان', 'إعلان 2', null), isFalse);
    expect(ReportMeasure.returned.filters, {'mark': 'returned'});
    expect(ReportMeasure.arrived.filters, {'place': 'arrived', 'mark': 'created'});
  });

  testWidgets('ترتيب الواصل قبل العرض والبحث يطابق الجدول كاملاً ويفتح نفس المتجر والفترة', (
    tester,
  ) async {
    tester.view
      ..physicalSize = const Size(320, 720)
      ..devicePixelRatio = 1;
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.5;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.runAsync(loadFonts);
    final server = FakeServer({'GET /me': (_) => me(), 'GET /report': (_) => _data()});
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    Future<void> tap(String name) => _tap(tester, find.text(name));
    await tap('المزيد');
    await tap('التقارير');
    await _tap(tester, find.textContaining('تاريخ الإضافة ·'));
    await tap('الكرادة');
    await tap('اعرض التقرير');
    final range = server.queries['GET /report']!;
    expect(range['storeId'], '1');
    expect(find.text('إعلانات'), findsNothing);
    await tap('عرض المزيد');
    expect(find.text('إعلانات'), findsOneWidget);
    await tap('عرض أول 6');
    await tap('الواصل');
    expect(find.text('إعلانات'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, 'كراده ٧');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.text('إعلانات'), findsNothing);
    await tap('متجر 7');
    expect(server.queries['GET /shipments'], {
      ...range,
      'channel': '7',
      'place': 'arrived',
      'mark': 'created',
    });
    await _tap(tester, find.byTooltip('رجوع'));
    await tap('المحافظات');
    await tap('الراجع');
    await tap('البصرة');
    expect(server.queries['GET /shipments'], {
      ...range,
      'governorate': 'basra',
      'mark': 'returned',
    });
    await _tap(tester, find.byTooltip('رجوع'));
    await tap('المتاجر');
    await tap('الواصل');
    await tap('الكرادة');
    expect(server.queries['GET /shipments'], {...range, 'mark': 'created', 'place': 'arrived'});
    await _tap(tester, find.byTooltip('رجوع'));
    await tap('قنوات البيع');
    await tap('التحصيل');
    expect(find.text('60,000 د.ع'), findsOneWidget);
    await _tap(tester, find.byTooltip('إخفاء المبالغ'));
    expect(find.text('التحصيل'), findsNothing);
    expect(find.textContaining('60,000'), findsNothing);
    final calls = server.allTo('GET /shipments').length;
    await tap('متجر 1');
    expect(server.allTo('GET /shipments'), hasLength(calls));
    expect(tester.takeException(), isNull);
  });
}
