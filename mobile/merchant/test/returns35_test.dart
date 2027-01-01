import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/returns.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';

class _Api extends Api {
  _Api({this.extra = 0}) : super(address: 'https://server.test');
  final int extra;
  final requests = <String>[];
  final review = handoverRow(
    kind: 'return',
    status: 'done',
    over: {'id': 10, 'storeName': 'قيد المراجعة', 'objectBy': '2026-12-27T10:00:00Z'},
  );

  @override
  Future<Json> get(String path, [Map<String, Object?> query = const {}]) async {
    if (path == '/health') return {'isTraining': isTraining};
    requests.add(path);
    switch (path) {
      case '/merchant-app/shipment-counts':
        return {
          'needs': 1,
          'running': 4,
          'returning': 23,
          'deliveredToday': 3,
          'yours': 2,
          'company': 1,
          'courier': 1,
          'heldBack': 0,
          'unprinted': 1,
        };
      case '/merchant-app/shipments':
        expect(query['view'], 'returning');
        const back = {'place': 'back', 'title': 'راجع', 'tone': 'returning', 'stage': null};
        if (query['cursor'] == 7) {
          return page([
            shipment(
              number: '260000002',
              over: {
                ...back,
                'next': {'step': 'collect', 'text': 'استلمها'},
              },
            ),
          ]);
        }
        return {
          ...page([shipment(over: back)]),
          'nextCursor': 7,
        };
      case '/merchant-app/handover-work':
        return handoverWork(
          confirms: [
            handoverRow(over: {'storeName': 'تسليم صادر'}),
            handoverRow(kind: 'return'),
            handoverRow(kind: 'return'),
            for (var i = 0; i < extra; i++) handoverRow(kind: 'return', over: {'id': 20 + i}),
          ],
          toCheck: [review],
        );
      case '/merchant-app/handovers':
        expect(query['kind'], 'return');
        if (query['cursor'] == 11) {
          return page([
            handoverRow(
              kind: 'return',
              status: 'done',
              over: {'id': 12, 'storeName': 'الواصل السابق'},
            ),
          ]);
        }
        return {
          ...page([
            handoverRow(status: 'done', over: {'storeName': 'تسليم صادر'}),
            review,
            handoverRow(
              kind: 'return',
              status: 'cancelled',
              over: {'id': 11, 'storeName': 'ملغاة'},
            ),
          ]),
          'nextCursor': 11,
        };
      default:
        throw StateError(path);
    }
  }
}

void main() {
  late _Api api;

  Future<void> open(WidgetTester tester, String job, {int extra = 0}) async {
    await tester.runAsync(loadFonts);
    api = _Api(extra: extra);
    final router = GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => const ReturnsScreen()),
        GoRoute(
          path: '/handovers/:id',
          builder: (_, state) => Text("دفعة ${state.pathParameters['id']}"),
        ),
      ],
    );
    addTearDown(router.dispose);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 1800);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    final now = MemberNow.fromJson(me(job: job, powers: [])['current'] as Json);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiProvider.overrideWithValue(api),
          workplaceProvider.overrideWithValue(1),
          nowProvider.overrideWithValue(now),
        ],
        child: DahabApp(title: 'المتجر', router: router),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String label) async {
    final exact = find.text(label);
    final target = exact.evaluate().isEmpty ? find.textContaining(label) : exact;
    await tester.ensureVisible(target);
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  testWidgets('لا يستعلم عن الرواجع دون قراءة الشحنات', (tester) async {
    await open(tester, 'accountant');
    expect(api.requests, isEmpty);
    expect(find.text('الرواجع لمن يرى الطلبات في حسابكم.'), findsOneWidget);
  });

  testWidgets('المطّلع يرى الراجع وعدده دون دفعات أو تأكيدات', (tester) async {
    await open(tester, 'viewer');
    expect(find.text(formatNumber(23)), findsOneWidget);
    expect(find.textContaining('260000001'), findsOneWidget);
    expect(find.text('ما استلمته'), findsNothing);
    expect(
      api.requests,
      unorderedEquals(['/merchant-app/shipments', '/merchant-app/shipment-counts']),
    );
  });

  testWidgets('جاهز للاستلام يواصل التحميل بعد صفحة بلا مطابق', (tester) async {
    await open(tester, 'packing');
    await tap(tester, 'جاهز للاستلام');
    expect(find.textContaining('مما عرضناه فقط'), findsOneWidget);
    expect(find.textContaining('260000001'), findsNothing);
    await tap(tester, 'عرض المزيد');
    expect(find.textContaining('260000002'), findsOneWidget);
    expect(find.textContaining('260000001'), findsNothing);
    expect(find.text(formatNumber(23)), findsOneWidget);
    expect(api.requests, isNot(contains('/merchant-app/handovers')));
  });

  testWidgets('يفصل الاستلام عن التسليم ولا يكرر دفعة المراجعة في السجل', (tester) async {
    await open(tester, 'packing');
    expect(find.textContaining('أكّد استلام الراجع'), findsOneWidget);
    await tap(tester, 'ما استلمته');
    expect(find.textContaining('قيد المراجعة'), findsOneWidget);
    expect(find.textContaining('تسليم صادر'), findsNothing);
    expect(find.textContaining('ملغاة'), findsNothing);
    await tap(tester, 'عرض الأقدم');
    expect(find.textContaining('الواصل السابق'), findsOneWidget);
    await tap(tester, 'أكّد استلام الراجع');
    expect(find.text('دفعة 9'), findsOneWidget);
  });
  testWidgets('يعرض مهام استلام الراجع على دفعات ويمكن اختصارها', (tester) async {
    await open(tester, 'packing', extra: 4);
    expect(find.textContaining('أكّد استلام الراجع'), findsNWidgets(4));
    await tap(tester, 'عرض دفعات أخرى');
    expect(find.textContaining('أكّد استلام الراجع'), findsNWidgets(5));
    expect(find.textContaining('قيد المراجعة'), findsOneWidget);
    await tap(tester, 'اختصار الدفعات');
    expect(find.textContaining('أكّد استلام الراجع'), findsNWidgets(4));
  });
}
