import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);
  Future<void> tap(WidgetTester tester, String text) async {
    final item = find.text(text).last;
    await tester.ensureVisible(item);
    await tester.pumpAndSettle();
    await tester.tap(item);
    await tester.pumpAndSettle();
  }

  Future<FakeServer> open(WidgetTester tester, {bool more = false}) async {
    tester.view
      ..physicalSize = const Size(320, 780)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    late final FakeServer server;
    server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments': (_) {
        // قد تطلب الرئيسية أو شاشة شحناتي الصفحة الأولى أكثر من مرة.
        if (more && server.queries['GET /shipments']?['cursor'] == '3') {
          return page([
            shipment(number: '260000004', over: {'recipientName': 'ليث جواد'}),
          ]);
        }
        return {
          ...page([
            shipment(over: {'reference': 'INV-002'}),
            shipment(
              number: '260000002',
              over: {
                'recipientName': 'كرار حيدر',
                'recipientPhone': '07801234567',
                'reference': 'INV-201',
              },
            ),
            shipment(
              number: '260000003',
              over: {
                'recipientName': 'سعد علي',
                'recipientPhone': '07707774444',
                'reference': 'INV-202',
              },
            ),
          ]),
          if (more) 'nextCursor': 3,
        };
      },
      'POST /labels/printed': (_) => {'ok': true},
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tap(tester, 'جاهز للطباعة');
    await tap(tester, 'حدّد للطباعة أو التأجيل');
    await tester.tap(find.byTooltip('بحث في الشحنات المحمّلة'));
    await tester.pumpAndSettle();
    return server;
  }

  Future<void> search(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField).last, text);
    await tester.pumpAndSettle();
  }

  testWidgets('البحث محلي ويجمع المحدد ولو كان خارج البحث الجديد دون إضافة غير المعروض', (
    tester,
  ) async {
    final server = await open(tester);
    final reads = server.allTo('GET /shipments').length;
    await search(tester, 'inv-٠٠٢');
    expect(find.text('كرار حيدر'), findsNothing);
    await tap(tester, 'حدّد المعروض');
    await search(tester, '+٩٦٤ ٧٨٠ ١٢٣ ٤٥٦٧');
    expect(find.text('مريم حسن'), findsNothing);
    expect(find.text('كرار حيدر'), findsOneWidget);
    await tap(tester, 'حدّد المعروض');
    expect(find.text('المحدد 2 · خارج النتائج 1'), findsOneWidget);
    await tap(tester, 'ألغِ تحديد المعروض');
    expect(find.text('المحدد 1 · خارج النتائج 1'), findsOneWidget);
    await search(tester, '۲۶۰۰۰۰۰۰۳');
    await tap(tester, 'حدّد المعروض');
    await tap(tester, 'المحدد فقط');
    expect(find.text('مريم حسن'), findsOneWidget);
    expect(find.text('سعد علي'), findsOneWidget);
    expect(find.text('كرار حيدر'), findsNothing);
    await tap(tester, 'عرض الكل');
    expect(find.text('كرار حيدر'), findsOneWidget);
    expect(server.allTo('GET /shipments').length, reads);
    await tap(tester, 'تجهيز المحدد (2)');
    await tap(tester, 'تأكيد الطباعة');
    await tap(tester, 'أؤكد خروج الملصقات');
    expect(server.lastTo('POST /labels/printed'), {
      'numbers': ['260000001', '260000003'],
    });
    expect(tester.takeException(), isNull);
  });

  testWidgets('البحث في المحمّل يكمل الصفحة التالية بصراحة عند غياب الاسم', (tester) async {
    final server = await open(tester, more: true);
    await search(tester, 'ليث');
    expect(find.textContaining('لا تطابق في الشحنات المحمّلة'), findsOneWidget);
    expect(find.text('حدّد المعروض'), findsNothing);
    await tap(tester, 'عرض المزيد');
    expect(server.queries['GET /shipments']?['cursor'], '3');
    expect(find.text('ليث جواد'), findsOneWidget);
    expect(find.text('سعد علي'), findsNothing);
    await tap(tester, 'حدّد المعروض');
    await tap(tester, 'المحدد فقط');
    expect(find.text('تجهيز المحدد (1)'), findsOneWidget);
    expect(server.allTo('POST /labels/printed'), isEmpty);
  });

  testWidgets('مراجعة المتبقي تحفظ المختار وتكتمل محلياً على هاتف ضيق بخط كبير', (tester) async {
    final server = await open(tester);
    await tester.tap(find.byTooltip('إغلاق البحث'));
    await tester.pumpAndSettle();
    final reads = server.allTo('GET /shipments').length;
    await tap(tester, 'مريم حسن');
    tester.platformDispatcher.textScaleFactorTestValue = 1.4;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpAndSettle();
    expect(find.text('المحدد 1 من 3 محمّلة'), findsOneWidget);
    await tap(tester, 'عرض المتبقي (2)');
    expect(find.text('مريم حسن'), findsNothing);
    expect(find.text('تعرض غير المحدد فقط · 2'), findsOneWidget);
    await tap(tester, 'كرار حيدر');
    expect(find.text('تجهيز المحدد (2)'), findsOneWidget);
    expect(find.text('كرار حيدر'), findsNothing);
    await tap(tester, 'حدّد المعروض');
    expect(find.text('تجهيز المحدد (3)'), findsOneWidget);
    expect(find.text('المحدد 3 من 3 محمّلة'), findsOneWidget);
    expect(find.text('مريم حسن'), findsOneWidget);
    expect(server.allTo('GET /shipments').length, reads);
    expect(server.allTo('POST /labels/printed'), isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('الانتقال للموقع المكتمل يعرض عدّه دون طلب مندوب أو قراءة إضافية', (tester) async {
    tester.view
      ..physicalSize = const Size(320, 760)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: const []),
      'GET /handover-work': (_) => handoverWork(
        places: [
          {...place(), 'unprinted': 4},
          place(storeId: 2, name: 'المنصور', ready: 7),
        ],
      ),
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tap(tester, 'جاهزة للاستلام: 12، جهّزها');
    tester.platformDispatcher.textScaleFactorTestValue = 1.5;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.pumpAndSettle();
    final reads = server.allTo('GET /handover-work').length;
    expect(find.text('مؤكدة الطباعة: 8 من 12'), findsOneWidget);
    expect(find.text('جاهز للنقل في كل المواقع: 7'), findsOneWidget);
    await tap(tester, 'انتقل إلى المنصور · 7 جاهزة');
    expect(find.text('مؤكدة الطباعة: 7 من 7'), findsOneWidget);
    expect(find.text('بانتظار الطباعة: 4'), findsNothing);
    expect(server.allTo('GET /handover-work').length, reads);
    expect(server.allTo('POST /pickups'), isEmpty);
    expect(tester.takeException(), isNull);
  });
}
