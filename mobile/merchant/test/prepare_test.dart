import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/shipments/orders_screen.dart';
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

  /// ما عنده بلا ملصق، ومنه يختار عدة
  Future<void> choose(WidgetTester tester, String mark) async {
    await tap(tester, 'الطلبات');
    await tap(tester, mark);
    await tap(tester, 'اختر عدة');
  }

  testWidgets('«طلب جديد» في منتصف الشريط، والمسح من رأس الطلبات لا يضيف طلباً', (tester) async {
    final server = FakeServer({'GET /me': (_) => me()});
    await open(tester, server);
    final bar = tester.widget<AppTabBar>(find.byType(AppTabBar));
    expect(bar.tabs.map((tab) => tab.label), ['الرئيسية', 'الطلبات', 'للمندوب', 'المال']);
    expect(tester.getCenter(find.byType(BarDiamond)).dx, 160);
    await tap(tester, 'الطلبات');
    await tester.tap(find.byTooltip('امسح ملصقاً'));
    await tester.pumpAndSettle();
    expect(find.text('أمام الكاميرا'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('طلب جديد'), findsOneWidget);
    expect(server.allTo('POST /shipments'), isEmpty);
    expect(server.allTo('GET /report'), isEmpty);
  });

  testWidgets('يختار وصلين من ثلاثة ولا يؤكد الطباعة حتى يوافق على رقميهما', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipment-counts': (_) => shipmentCounts({'yours': 3, 'unprinted': 3}),
      'GET /shipments/260000001': (_) => shipmentFile(),
      'GET /shipments': (_) => page([
        shipment(),
        shipment(number: '260000002', over: {'recipientName': 'كرار حيدر'}),
        shipment(number: '260000003', over: {'recipientName': 'سعد علي'}),
      ]),
      'GET /labels': (_) => const Refusal(409, 'no_file', 'لم يجهز الملف'),
      'POST /labels/printed': (_) => {'ok': true},
    });
    await open(tester, server);
    await choose(tester, 'بلا ملصق 3');
    expect(server.queries['GET /shipments'], {
      'place': 'yours',
      'view': 'running',
      'mark': 'unprinted',
    });
    await tap(tester, 'مريم حسن');
    await tap(tester, 'سعد علي');
    await tap(tester, 'ماذا تعمل بها؟ (2)');
    await tap(tester, 'اطبع ملصقاتها');
    expect(find.text('طباعة ملصقين'), findsOneWidget);
    await tap(tester, 'ملصق 10×10');
    await tap(tester, 'أرسل الملف لمن يطبعه');
    expect(server.queries['GET /labels'], {'numbers': '260000001,260000003', 'paper': 'square'});
    expect(find.text('لم يجهز الملف'), findsOneWidget);
    expect(server.allTo('POST /labels/printed'), isEmpty);
    await tester.tap(find.byTooltip('رجوع').last);
    await tester.pumpAndSettle();
    await tap(tester, 'ماذا تعمل بها؟ (2)');
    await tap(tester, 'طبعتها من قبل');
    expect(find.text('260000001، 260000003'), findsOneWidget);
    await tap(tester, 'رجوع للاختيار');
    expect(server.allTo('POST /labels/printed'), isEmpty);
    await tap(tester, 'ماذا تعمل بها؟ (2)');
    await tap(tester, 'طبعتها من قبل');
    await tap(tester, 'نعم، طُبعت كلها');
    expect(server.allTo('POST /labels/printed'), [
      {
        'numbers': ['260000001', '260000003'],
      },
    ]);
    expect(server.allTo('POST /hold-back'), isEmpty);
    expect(find.byType(PrepareScreen), findsNothing);
    expect(find.byType(OrdersScreen), findsOneWidget);
  });

  for (final held in [false, true]) {
    testWidgets(
      '${held ? 'يعيد ما أبقاه للمندوب' : 'يبقي طلباً عنده'} بعد تأكيد واضح وإعادة المحاولة',
      (tester) async {
        var rejected = true;
        final server = FakeServer({
          'GET /me': (_) => me(),
          'GET /shipment-counts': (_) => shipmentCounts({'yours': 1, 'heldBack': held ? 1 : 0}),
          'GET /shipments': (_) => page([
            shipment(over: {'isHeldBack': held}),
          ]),
          'POST /hold-back': (_) =>
              rejected ? const Refusal(409, 'in_handover', 'بدأ عدّ المندوب') : {'ok': true},
        });
        await open(tester, server);
        await choose(tester, held ? 'أبقيتها عندك 1' : 'عندك');
        await tap(tester, 'حدّد المعروض');
        for (final first in [true, false]) {
          rejected = first;
          await tap(tester, 'ماذا تعمل بها؟ (1)');
          await tap(tester, held ? 'أعدها للمندوب' : 'أبقها عندي');
          expect(server.allTo('POST /hold-back'), hasLength(first ? 0 : 1));
          await tap(tester, held ? 'نعم، أعدها للمندوب' : 'نعم، أبقها عندي');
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
    await choose(tester, 'عندك');
    final container = ProviderScope.containerOf(
      tester.element(find.byType(PrepareScreen)),
      listen: false,
    );
    await tap(tester, 'حدّد المعروض');
    await tap(tester, 'ماذا تعمل بها؟ (1)');
    await tap(tester, 'طبعتها من قبل');
    rows = [shipment(number: '260000004')];
    container.invalidate(ordersProvider);
    await tester.pumpAndSettle();
    await tap(tester, 'نعم، طُبعت كلها');
    expect(server.allTo('POST /labels/printed'), isEmpty);
    expect(find.text('ماذا تعمل بها؟ (0)'), findsOneWidget);
  });

  testWidgets('المطّلع يرى ما عنده ولا يطبع ولا يُبقي', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'viewer', powers: const []),
      'GET /shipment-counts': (_) => shipmentCounts({'yours': 3, 'unprinted': 3}),
    });
    await open(tester, server);
    await tap(tester, 'الطلبات');
    await tap(tester, 'بلا ملصق 3');
    expect(find.text('اختر عدة'), findsNothing);
    expect(find.text('للمندوب'), findsNothing);
    expect(find.text('جهّزها للمندوب'), findsNothing);
    expect(server.allTo('GET /labels'), isEmpty);
  });
}
