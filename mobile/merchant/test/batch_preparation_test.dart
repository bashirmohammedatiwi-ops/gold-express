import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/handovers/batch_screen.dart';
import 'package:merchant/handovers/handover_data.dart';
import 'package:merchant/handovers/tasks.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);
  Future<void> tap(WidgetTester tester, String label) async {
    final target = find.text(label).last;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(320, 1200);
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tap(tester, 'جاهزة للاستلام: 12، جهّزها');
  }

  Future<void> reload(WidgetTester tester) async {
    final context = tester.element(find.byType(BatchScreen));
    ProviderScope.containerOf(context, listen: false).invalidate(handoverWorkProvider);
    await tester.pumpAndSettle();
  }

  testWidgets('ملف المتجر يبيّن نطاق الطباعة ولا يؤكد خروج الورق عند فتح الخيارات', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: const []),
      'GET /handover-work': (_) => handoverWork(
        places: [
          {...place(), 'unprinted': 4, 'heldBack': 3},
          place(storeId: 2, name: 'المنصور', ready: 7),
        ],
      ),
    });
    await open(tester, server);
    expect(find.text('مؤكدة الطباعة: 8 من 12'), findsOneWidget);
    expect(find.text('بانتظار الطباعة: 4'), findsOneWidget);
    expect(find.text('مؤجلة خارج العدد: 3'), findsOneWidget);
    await tap(tester, 'اطبعها كلها');
    expect(find.textContaining('كل الشحنات الجاهزة في الكرادة'), findsOneWidget);
    expect(find.text('10 × 15'), findsOneWidget);
    expect(find.text('10 × 10'), findsOneWidget);
    expect(find.textContaining('QR يفتح رابط التتبّع'), findsOneWidget);
    expect(find.textContaining('Code 128'), findsOneWidget);
    expect(tester.widget<Text>(find.text('10 × 15')).textDirection, TextDirection.ltr);
    expect(server.allTo('GET /labels'), isEmpty);
    expect(server.allTo('POST /labels/printed'), isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('طباعة الجاهز بمقاس 10 في 15 تحافظ على المتجر ولا تؤكد الطباعة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: const []),
      'GET /handover-work': (_) => handoverWork(places: [place()]),
      'GET /labels': (_) => const Refusal(409, 'no_file', 'لم يجهز الملف'),
    });
    await open(tester, server);
    await tap(tester, 'اطبعها كلها');
    await tap(tester, '10 × 15');
    expect(server.queries['GET /labels'], {'storeId': '1', 'paper': 'label'});
    expect(server.allTo('POST /labels/printed'), isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('لا ينتقل الموعد إلى متجر آخر عند اختفاء الأول أو انتهاء فترة الحجز', (tester) async {
    final second = place(storeId: 2, name: 'المنصور', ready: 7);
    var places = [place(), second];
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: const []),
      'GET /handover-work': (_) => handoverWork(places: places),
    });
    await open(tester, server);
    await tap(tester, 'غداً صباحاً');
    places = [second];
    await reload(tester);
    expect(find.text('لم يعد الموقع المحدد متاحاً'), findsOneWidget);
    expect(find.text('اطلب المندوب'), findsNothing);
    await tap(tester, 'المنصور 7');
    expect(
      tester.widget<AppButton>(find.widgetWithText(AppButton, 'اطلب المندوب')).onPressed,
      isNull,
    );
    await tap(tester, 'غداً صباحاً');
    places = [
      {...second, 'times': <Json>[]},
    ];
    await reload(tester);
    expect(find.textContaining('لا مواعيد متاحة الآن'), findsOneWidget);
    expect(find.text('اطلب المندوب'), findsNothing);
    places = [second];
    await reload(tester);
    expect(
      tester.widget<AppButton>(find.widgetWithText(AppButton, 'اطلب المندوب')).onPressed,
      isNull,
    );
    places = [];
    await reload(tester);
    expect(find.text('لا شحنات جاهزة الآن'), findsOneWidget);
    expect(server.allTo('POST /pickups'), isEmpty);
  });

  test('عداد النقل يستثني كل الموقع غير المكتمل والمطلوب له مندوب وقيد العدّ', () {
    final work = OwnHandoverWork.fromJson(
      handoverWork(
        places: [
          place(),
          {...place(storeId: 2, name: 'المنصور'), 'unprinted': 1},
          place(storeId: 3, name: 'النجف', pickup: pickup()),
          place(storeId: 4, name: 'الكوفة', ready: 5),
          place(storeId: 5, name: 'الجامعة', ready: 3),
        ],
        confirms: [
          handoverRow(),
          handoverRow(kind: 'return', over: {'storeName': 'الجامعة'}),
        ],
      ),
    );
    expect(readyToMove(work), 8);
  });

  testWidgets('العدّ الوارد يوقف طلب المندوب ويفتح كشفه دون إرساله', (tester) async {
    var pending = false;
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: const []),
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
    expect(find.text('اطلب المندوب'), findsNothing);
    expect(find.text('عدّها بالكاميرا'), findsNothing);
    await tap(tester, 'راجع العدد');
    expect(find.text('المندوب عندك'), findsOneWidget);
    expect(server.allTo('POST /pickups'), isEmpty);
    expect(server.allTo('POST /handovers/8/answer'), isEmpty);
  });

  testWidgets('الدخول العام يفضل المكتمل ويحتفظ باختيار الحساب الصريح', (tester) async {
    final first = {...place(), 'storeId': null, 'storeName': null, 'unprinted': 4};
    final other = place(storeId: 2, name: 'المنصور', ready: 7);
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: const []),
      'GET /handover-work': (_) => handoverWork(places: [first, other]),
    });
    await open(tester, server);
    expect(find.text('بانتظار الطباعة: 4'), findsOneWidget);
    expect(find.text('اطلب المندوب'), findsOneWidget);
    final router = GoRouter.of(tester.element(find.byType(BatchScreen)));
    router.go('/batch');
    await tester.pumpAndSettle();
    expect(find.text('مؤكدة الطباعة: 7 من 7'), findsOneWidget);
    await tap(tester, 'الحساب 12');
    await reload(tester);
    expect(find.text('بانتظار الطباعة: 4'), findsOneWidget);
    expect(find.textContaining('جاهز للنقل في كل المواقع: 7'), findsOneWidget);
  });

  testWidgets('المتجر الموقوف يقرأ تفاصيل التجهيز دون طلب مندوب جديد', (tester) async {
    final profile = me(job: 'packing', powers: const []);
    final server = FakeServer({
      'GET /me': (_) => {
        ...profile,
        'current': {...profile['current'] as Json, 'isMerchantActive': false},
      },
      'GET /handover-work': (_) => handoverWork(places: [place()]),
    });
    await open(tester, server);
    expect(find.textContaining('لا يمكن طلب مندوب جديد'), findsOneWidget);
    expect(find.text('اطلب المندوب'), findsNothing);
    expect(find.text('مؤكدة الطباعة: 12 من 12'), findsOneWidget);
  });
}
