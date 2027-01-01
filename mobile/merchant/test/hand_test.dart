import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/handovers/hand_screen.dart';
import 'package:merchant/handovers/handover_data.dart';

import 'fake_server.dart';

/// «للمندوب»: ماذا يُطبع، ومتى يأتي المندوب، وتأكيد العدد. كلها في قسم واحد بترتيبها
void main() {
  setUp(startEmptyPhone);
  Future<void> tap(WidgetTester tester, String label) async {
    final target = find.text(label).last;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  /// موظف التجهيز يبدأ يومه من هذا القسم
  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(320, 1200);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> reload(WidgetTester tester) async {
    final context = tester.element(find.byType(HandScreen));
    ProviderScope.containerOf(context, listen: false).invalidate(handoverWorkProvider);
    await tester.pumpAndSettle();
  }

  AppButton button(WidgetTester tester, String label) =>
      tester.widget<AppButton>(find.widgetWithText(AppButton, label));

  Json packer() => me(job: 'packing', powers: const []);

  testWidgets('الخطوات بترتيبها: ما بقي بلا ملصق أولاً، والموعد الأقرب مختار', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(
        places: [
          {...place(), 'unprinted': 4, 'heldBack': 1},
        ],
      ),
      'GET /shipments': (_) => page([shipment()]),
      'POST /pickups': (_) => {'id': 6},
    });
    await open(tester, server);
    expect(find.text('12 طلباً عندك، لم تُرسل بعد'), findsOneWidget);
    expect(find.text('4 منها بلا ملصق'), findsOneWidget);
    expect(find.text('الطلبات التي يأخذها (12)'), findsOneWidget);
    expect(find.text('أبقيتها عندك (1)'), findsOneWidget);
    expect(button(tester, 'اطبع الناقص (4)').kind, ButtonKind.gold);
    // من يجهّز لا يعنيه المبلغ
    expect(find.text('45,000'), findsNothing);
    await tap(tester, 'اطلب المندوب');
    expect(server.lastTo('POST /pickups')..remove('requestId'), {
      'storeId': 1,
      'day': '2026-12-27',
      'part': 'morning',
      'note': null,
    });
    expect(tester.takeException(), isNull);
  });

  testWidgets('اطبع الناقص: ما بلا ملصق في هذا المتجر وحده، ولا يُسجل قبل أن يقول إنه خرج', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(
        places: [
          {...place(), 'unprinted': 1},
        ],
      ),
      'GET /shipments': (_) => page([
        shipment(over: {'storeName': 'الكرادة'}),
        shipment(number: '260000009', over: {'storeName': null}),
      ]),
      'GET /shipments/260000001': (_) => shipmentFile(),
      'GET /labels': (_) => const Refusal(409, 'no_file', 'لم يجهز الملف'),
    });
    await open(tester, server);
    await tap(tester, 'اطبع الناقص (1)');
    expect(server.queries['GET /shipments'], {
      ...{'view': 'running', 'place': 'yours', 'mark': 'unprinted', 'storeId': '1'},
    });
    expect(find.text('طباعة الملصق'), findsOneWidget);
    await tap(tester, 'أرسل الملف لمن يطبعه');
    expect(server.queries['GET /labels'], {'numbers': '260000001', 'paper': 'label'});
    expect(find.text('لم يجهز الملف'), findsOneWidget);
    expect(server.allTo('POST /labels/printed'), isEmpty);
  });

  testWidgets('أكثر من مئة بلا ملصق: الزر يقول كم يخرج الآن، لا العدد كله', (tester) async {
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => packer(),
        'GET /handover-work': (_) => handoverWork(
          places: [
            {...place(ready: 200), 'unprinted': 200},
          ],
        ),
      }),
    );
    expect(find.text('اطبع أول 100'), findsOneWidget);
    expect(find.text('200 بلا ملصق، ويخرج منها 100 في كل مرة'), findsOneWidget);
  });

  testWidgets('يُبقي طلباً عنده، ويعيد غيره للمندوب', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(
        places: [
          {...place(ready: 1), 'heldBack': 1},
        ],
      ),
      'POST /hold-back': (_) => {'ok': true},
    });
    await open(tester, server);
    await tap(tester, 'أبقه عندي');
    expect(server.lastTo('POST /hold-back'), {
      'numbers': ['260000001'],
      'isHeldBack': true,
    });
    await tap(tester, 'أعده للمندوب');
    expect(server.lastTo('POST /hold-back'), {
      'numbers': ['260000001'],
      'isHeldBack': false,
    });
  });

  testWidgets('لا ينتقل الموعد إلى متجر آخر عند اختفاء الأول أو انتهاء مواعيده', (tester) async {
    final second = place(storeId: 2, name: 'المنصور', ready: 7);
    var places = [place(), second];
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(places: places),
    });
    await open(tester, server);
    await tap(tester, 'غداً بعد الظهر');
    places = [second];
    await reload(tester);
    expect(find.textContaining('هذا المنصور، فاختر موعده'), findsOneWidget);
    expect(button(tester, 'اطلب المندوب').onPressed, isNull);
    await tap(tester, 'غداً صباحاً');
    expect(find.textContaining('هذا المنصور، فاختر موعده'), findsNothing);
    expect(button(tester, 'اطلب المندوب').onPressed, isNotNull);
    places = [
      {...second, 'times': <Json>[]},
    ];
    await reload(tester);
    expect(find.textContaining('لا مواعيد الآن'), findsOneWidget);
    expect(find.widgetWithText(AppButton, 'اطلب المندوب'), findsNothing);
    places = [];
    await reload(tester);
    expect(find.text('لا طلبات جاهزة للمندوب'), findsOneWidget);
    expect(server.allTo('POST /pickups'), isEmpty);
  });

  testWidgets('وصل المندوب وهو يختار الموعد: يؤكد العدد، ولا يطلب مندوباً ثانياً', (tester) async {
    var pending = false;
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) =>
          handoverWork(places: [place()], confirms: pending ? [handoverRow()] : const []),
      'GET /handovers/8': (_) => {
        ...handoverRow(),
        'items': [handoverItem('1', 'نور'), handoverItem('2', 'سجى')],
        'left': <Json>[],
      },
    });
    await open(tester, server);
    await tap(tester, 'غداً صباحاً');
    pending = true;
    await reload(tester);
    expect(find.widgetWithText(AppButton, 'اطلب المندوب'), findsNothing);
    await tap(tester, 'أكّد العدد وسلّم');
    expect(find.text('المندوب عندك'), findsOneWidget);
    expect(server.allTo('POST /pickups'), isEmpty);
    expect(server.allTo('POST /handovers/8/answer'), isEmpty);
  });

  testWidgets('يفتح على ما لم يُطلب له مندوب، وما لا متجر له اسمه «الحساب»', (tester) async {
    final first = {...place(pickup: pickup()), 'storeId': null, 'storeName': null};
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(
        places: [
          first,
          place(storeId: 2, name: 'المنصور', ready: 7),
        ],
      ),
    });
    await open(tester, server);
    expect(find.text('الطلبات التي يأخذها (7)'), findsOneWidget);
    await tap(tester, 'الحساب 12');
    await reload(tester);
    expect(find.text('الطلبات التي يأخذها (12)'), findsOneWidget);
    expect(find.text('غيّر الموعد'), findsOneWidget);
  });

  testWidgets('المتجر الموقوف يطبع ما عنده ولا يطلب مندوباً جديداً', (tester) async {
    final profile = packer();
    final server = FakeServer({
      'GET /me': (_) => {
        ...profile,
        'current': {...profile['current'] as Json, 'isMerchantActive': false},
      },
      'GET /handover-work': (_) => handoverWork(places: [place()]),
    });
    await open(tester, server);
    expect(find.textContaining('لا يُطلب مندوب جديد'), findsOneWidget);
    expect(find.widgetWithText(AppButton, 'اطلب المندوب'), findsNothing);
  });

  testWidgets('خط كبير على هاتف ضيق: الخطوات تُقرأ ولا يُقص شيء', (tester) async {
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.6;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.runAsync(loadFonts);
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => packer(),
        'GET /handover-work': (_) => handoverWork(
          places: [
            {...place(), 'unprinted': 4},
            place(storeId: 2, name: 'المنصور', ready: 7),
          ],
          confirms: [handoverRow(kind: 'return')],
        ),
      }),
    );
    expect(tester.takeException(), isNull);
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
  });
}
