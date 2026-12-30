import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/shipments/prepare_screen.dart';
import 'package:merchant/shipments/shipment_data.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(320, 720)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String label) async {
    final item = find.text(label).last;
    await tester.ensureVisible(item);
    await tester.pumpAndSettle();
    await tester.tap(item);
    await tester.pumpAndSettle();
  }

  testWidgets('المسح في المنتصف لا يفتح إنشاء شحنة، والرجوع يستعيد الرئيسية', (tester) async {
    final server = FakeServer({'GET /me': (_) => me()});
    await open(tester, server);
    final bar = tester.widget<AppTabBar>(find.byType(AppTabBar));
    expect(bar.tabs.map((tab) => tab.label), ['الرئيسية', 'المحفظة', 'التقارير', 'حسابي']);
    final scanner = find.byType(BarDiamond);
    expect(tester.getCenter(scanner).dx, 160);
    await tester.tap(scanner);
    await tester.pumpAndSettle();
    expect(find.text('أمام الكاميرا'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('إنشاء شحنة'), findsOneWidget);
    expect(server.allTo('POST /shipments'), isEmpty);
    expect(server.allTo('GET /report'), isEmpty);
  });

  testWidgets('يختار وصلين من ثلاثة ولا يؤكد الطباعة حتى يوافق على رقميهما', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments': (_) => page([
        shipment(),
        shipment(number: '260000002', over: {'recipientName': 'كرار حيدر'}),
        shipment(number: '260000003', over: {'recipientName': 'سعد علي'}),
      ]),
      'GET /labels': (_) => const Refusal(409, 'no_file', 'لم يجهز الملف'),
      'POST /labels/printed': (_) => {'ok': true},
    });
    await open(tester, server);
    await tap(tester, 'جاهز للطباعة');
    expect(server.queries['GET /shipments'], {
      'place': 'yours',
      'view': 'running',
      'mark': 'unprinted',
    });
    await tap(tester, 'حدّد للطباعة أو التأجيل');
    await tap(tester, 'مريم حسن');
    await tap(tester, 'سعد علي');
    await tap(tester, 'تجهيز المحدد (2)');
    await tap(tester, 'اطبع المحدد');
    await tap(tester, 'ورق A4 · أربعة ملصقات');
    expect(server.queries['GET /labels'], {'numbers': '260000001,260000003', 'paper': 'a4'});
    expect(find.text('لم يجهز الملف'), findsOneWidget);
    expect(server.allTo('POST /labels/printed'), isEmpty);
    await tap(tester, 'تأكيد الطباعة');
    expect(find.text('260000001، 260000003'), findsOneWidget);
    await tap(tester, 'رجوع للاختيار');
    expect(server.allTo('POST /labels/printed'), isEmpty);
    await tap(tester, 'تجهيز المحدد (2)');
    await tap(tester, 'تأكيد الطباعة');
    await tap(tester, 'أؤكد خروج الملصقات');
    expect(server.allTo('POST /labels/printed'), [
      {
        'numbers': ['260000001', '260000003'],
      },
    ]);
    expect(server.allTo('POST /hold-back'), isEmpty);
    expect(find.byType(PrepareScreen), findsNothing);
    expect(find.text('جاهز للطباعة'), findsOneWidget);
  });

  for (final held in [false, true]) {
    testWidgets(
      'تغيير حالة التأجيل من ${held ? 'مؤجلة' : 'جاهزة'} بعد تأكيد واضح وإعادة المحاولة',
      (tester) async {
        var rejected = true;
        final server = FakeServer({
          'GET /me': (_) => me(),
          'GET /shipments': (_) => page([
            shipment(over: {'isHeldBack': held}),
          ]),
          'POST /hold-back': (_) =>
              rejected ? const Refusal(409, 'in_handover', 'بدأ عدّ المندوب') : {'ok': true},
        });
        await open(tester, server);
        await tap(tester, held ? 'مؤجلة عندك' : 'عندك');
        await tap(tester, held ? 'حدّد لإعادة النقل' : 'حدّد للطباعة أو التأجيل');
        await tap(tester, 'حدّد المعروض');
        for (final first in [true, false]) {
          rejected = first;
          await tap(tester, 'تجهيز المحدد (1)');
          await tap(tester, held ? 'أعد للنقل' : 'أجّل النقل');
          expect(server.allTo('POST /hold-back'), hasLength(first ? 0 : 1));
          await tap(tester, held ? 'نعم، أعد للنقل' : 'نعم، أجّل النقل');
          if (first) expect(find.text('بدأ عدّ المندوب'), findsOneWidget);
        }
        expect(server.lastTo('POST /hold-back'), {
          'numbers': ['260000001'],
          'isHeldBack': !held,
        });
        expect(server.allTo('POST /labels/printed'), isEmpty);
        expect(find.byType(PrepareScreen), findsNothing);
      },
    );
  }

  testWidgets('يتغير ما في القائمة أثناء التأكيد فلا يُرسل العدد القديم', (tester) async {
    var rows = [shipment()];
    final server = FakeServer({'GET /me': (_) => me(), 'GET /shipments': (_) => page(rows)});
    await open(tester, server);
    await tap(tester, 'جاهز للطباعة');
    await tap(tester, 'حدّد للطباعة أو التأجيل');
    final container = ProviderScope.containerOf(
      tester.element(find.byType(PrepareScreen)),
      listen: false,
    );
    await tap(tester, 'حدّد المعروض');
    await tap(tester, 'تجهيز المحدد (1)');
    await tap(tester, 'تأكيد الطباعة');
    rows = [shipment(number: '260000004')];
    container.invalidate(ordersProvider);
    await tester.pumpAndSettle();
    await tap(tester, 'أؤكد خروج الملصقات');
    expect(server.allTo('POST /labels/printed'), isEmpty);
    expect(find.text('تجهيز المحدد (0)'), findsOneWidget);
  });

  testWidgets('المطّلع لا يستطيع الطباعة ولا التأجيل من القائمة أو الأدوات', (tester) async {
    final server = FakeServer({'GET /me': (_) => me(job: 'viewer', powers: const [])});
    await open(tester, server);
    await tap(tester, 'كل الجارية');
    await tap(tester, 'جاهز للطباعة');
    expect(find.text('حدّد للطباعة أو التأجيل'), findsNothing);
    await tap(tester, 'حسابي');
    await tester.tap(find.byTooltip('أدوات المتجر'));
    await tester.pumpAndSettle();
    expect(find.text('جاهز للطباعة'), findsNothing);
    expect(find.text('جاهز للنقل'), findsNothing);
    expect(server.allTo('GET /labels'), isEmpty);
  });
}
