import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/report_period.dart';

import 'fake_server.dart';

Json _report({bool previous = false}) => {
  'created': previous ? 132 : 145,
  'arrived': 100,
  'returned': 17,
  'running': previous ? 15 : 28,
  'cancelled': 0,
  'lost': 0,
  'arrivedPerHundred': 85,
  'collected': 4500000,
  'fees': 500000,
  'net': 4000000,
  'governorates': [
    {'governorate': 'basra', 'created': 145, 'arrived': 100, 'returned': 17},
  ],
  'stores': [
    {'storeId': 1, 'storeName': 'الكرادة', 'created': 145, 'arrived': 100, 'returned': 17},
  ],
  'channels': [
    {
      'channelId': 7,
      'channelName': 'إنستغرام',
      'storeName': 'الكرادة',
      'created': 120,
      'arrived': 85,
      'returned': 17,
      'pieces': 150,
      'collected': 4050000,
    },
    {
      'channelId': null,
      'channelName': null,
      'storeName': null,
      'created': 25,
      'arrived': 15,
      'returned': 0,
      'pieces': 37,
      'collected': 450000,
    },
  ],
  'reasons': [
    {'reason': 'no_answer', 'text': 'لا يرد', 'count': 17},
  ],
};

void main() {
  setUp(startEmptyPhone);
  Future<FakeServer> start(WidgetTester tester, {bool viewer = false}) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 800);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.runAsync(loadFonts);
    late FakeServer server;
    server = FakeServer({
      'GET /me': (_) => viewer ? me(job: 'viewer', powers: []) : me(),
      'GET /report': (_) => _report(previous: server.allTo('GET /report').length > 1),
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    return server;
  }

  Future<void> tap(WidgetTester tester, Finder f) async {
    final target = f.last;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  test('المدة تشمل طرفيها ويحدد منتصف ليل العراق تاريخ اليوم', () {
    expect(iraqDay(DateTime.utc(2024, 2, 29, 20, 59)), '2024-02-29');
    expect(iraqDay(DateTime.utc(2024, 2, 29, 21)), '2024-03-01');
    final month = PeriodPreset.pastMonth.of('2024-03-11', 9);
    expect(month, (from: '2024-02-01', to: '2024-02-29', storeId: 9));
    expect(month.preceding, (from: '2024-01-03', to: '2024-01-31', storeId: 9));
    expect(PeriodPreset.week.of('2027-01-01', null).preceding, (
      from: '2026-12-19',
      to: '2026-12-25',
      storeId: null,
    ));
  });

  testWidgets('يعيد ترتيب اختصاراته وتبقى مختارة عند فتح التطبيق مجدداً', (tester) async {
    final server = await start(tester);
    expect(server.allTo('GET /report'), isEmpty);
    await tap(tester, find.text('المزيد'));
    await tap(tester, find.text('تخصيص اختصارات الرئيسية'));
    await tap(tester, find.text('سجل التسليم'));
    await tap(tester, find.text('زبائني'));
    await tap(tester, find.text('حفظ الاختصارات'));
    expect(find.text('زبائني'), findsOneWidget);
    expect(find.text('سجل التسليم'), findsNothing);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pumpAndSettle();
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    expect(find.text('زبائني'), findsOneWidget);
    await tap(tester, find.text('المزيد'));
    await tap(tester, find.text('تخصيص اختصارات الرئيسية'));
    await tap(tester, find.text('استعادة الترتيب الأصلي'));
    await tap(tester, find.text('حفظ الاختصارات'));
    expect(find.text('سجل التسليم'), findsOneWidget);
  });

  testWidgets('فترة التقرير والمتجر يرافقان العدد وقائمة الشحنات والتنزيل', (tester) async {
    final server = await start(tester);
    await tap(tester, find.text('التقارير'));
    await tap(tester, find.textContaining('تاريخ الإضافة ·'));
    await tap(tester, find.text('اليوم'));
    await tap(tester, find.text('الكرادة'));
    await tap(tester, find.text('اعرض التقرير'));
    final day = iraqDay(DateTime.now());
    final expected = {'from': day, 'to': day, 'storeId': 1};
    expect(server.queries['GET /report'], {...expected, 'storeId': '1'});
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, expected);
    await tap(tester, find.text('وصلت'));
    expect(server.queries['GET /shipments'], {
      ...expected,
      'storeId': '1',
      'place': 'arrived',
      'mark': 'created',
    });
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, {
      ...expected,
      'place': 'arrived',
      'mark': 'created',
    });
    await tap(tester, find.byTooltip('رجوع'));
    await tap(tester, find.text('التحصيل'));
    await tap(tester, find.text('إنستغرام'));
    expect(server.queries['GET /shipments'], {
      ...expected,
      'storeId': '1',
      'place': 'arrived',
      'mark': 'created',
      'channel': '7',
    });
    await tap(tester, find.byTooltip('رجوع'));
    await tap(tester, find.text('أسباب الراجع'));
    await tap(tester, find.text('لا يرد'));
    expect(server.queries['GET /shipments'], {
      ...expected,
      'storeId': '1',
      'mark': 'returned',
      'reason': 'no_answer',
    });
    await tap(tester, find.byTooltip('رجوع'));
    await tap(tester, find.text('المحافظات'));
    await tap(tester, find.text('البصرة'));
    expect(server.queries['GET /shipments'], {
      ...expected,
      'storeId': '1',
      'mark': 'created',
      'governorate': 'basra',
    });
  });

  testWidgets('لا يُجلب التقرير السابق إلا بالطلب ويُخفى المال من القنوات والتقرير مع الرئيسية', (
    tester,
  ) async {
    final server = await start(tester);
    await tap(tester, find.text('التقارير'));
    expect(server.allTo('GET /report'), hasLength(1));
    expect(find.text('4,000,000 د.ع'), findsOneWidget);
    await tap(tester, find.text('قارن بالفترة السابقة'));
    final last = PeriodPreset.week.of(iraqDay(DateTime.now()), null).preceding;
    expect(server.queries['GET /report'], last.query);
    expect(find.text('زيادة 13'), findsOneWidget);
    await tap(tester, find.text('التحصيل'));
    await tap(tester, find.byTooltip('إخفاء المبالغ'));
    expect(find.text('4,000,000 د.ع'), findsNothing);
    expect(find.text('التحصيل'), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    expect(find.bySemanticsLabel(RegExp('4,050,000')), findsNothing);
    await tap(tester, find.byTooltip('رجوع'));
    expect(find.text('2,150,000 د.ع'), findsNothing);
    expect(find.text('اسحب'), findsNothing);
  });

  testWidgets('الفترة المخصّصة تفتح التقويم ولا تغيّر الاختيار عند الإلغاء', (tester) async {
    final server = await start(tester);
    await tap(tester, find.text('التقارير'));
    await tap(tester, find.textContaining('تاريخ الإضافة ·'));
    await tap(tester, find.byIcon(LucideIcons.calendarDays));
    expect(find.text('تاريخ إنشاء الشحنات'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(server.allTo('GET /report'), hasLength(1));
    expect(find.text('85%'), findsOneWidget);
  });

  testWidgets('الرجوع من استيراد الملف المفتوح من الاختصارات يستعيد الرئيسية', (tester) async {
    final server = await start(tester);
    server.answers['GET /shipment-uploads'] = (_) => <Json>[];
    await tap(tester, find.text('المزيد'));
    await tap(tester, find.text('استيراد ملف'));
    expect(server.allTo('GET /shipment-uploads'), hasLength(1));
    expect(find.text('شحنات من Excel'), findsOneWidget);
    await tap(tester, find.byTooltip('رجوع'));
    expect(find.text('أين شحناتك الآن'), findsOneWidget);
  });

  testWidgets('المطّلع يقرأ نتائج الشحنات دون أجرة أو تنزيل أو جرد', (tester) async {
    await start(tester, viewer: true);
    await tap(tester, find.text('حسابي'));
    await tap(tester, find.byTooltip('أدوات المتجر'));
    expect(find.text('أسعار التوصيل'), findsNothing);
    expect(find.text('جرد الوصولات'), findsNothing);
    expect(find.text('تخصيص اختصارات الرئيسية'), findsNothing);
    await tap(tester, find.text('التقارير'));
    expect(find.text('صافي ما وصل'), findsNothing);
    expect(find.text('أجرة ما وصل'), findsNothing);
    expect(find.byType(DownloadAction), findsNothing);
    tester.view.physicalSize = const Size(320, 700);
    tester.platformDispatcher
      ..textScaleFactorTestValue = 1.8
      ..platformBrightnessTestValue = Brightness.dark;
    await tester.pumpAndSettle();
    await tap(tester, find.text('القطع'));
    expect(find.text('150'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
