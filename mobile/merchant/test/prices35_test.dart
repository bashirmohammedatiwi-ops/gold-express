import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/prices.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';

class _PricesApi extends Api {
  _PricesApi() : super(address: 'https://server.test');
  int extraAreas = 0;
  final requests = <Map<String, Object?>>[];

  @override
  Future<Json> get(String path, [Map<String, Object?> query = const {}]) async {
    if (path == '/health') return {'isTraining': isTraining};
    expect(path, '/merchant-app/prices');
    requests.add(query);
    final id = query['storeId'];
    return {
      'storeId': id,
      'storeName': id == 1 ? 'الكرادة' : 'المنصور',
      'branchName': 'فرع بغداد',
      'agreedUntil': '2028-01-01T12:00:00Z',
      'governorates': [
        {
          'governorate': 'erbil',
          'center': {'fee': id == 1 ? 3000 : 4000, 'returnFee': 0, 'isAgreed': true},
          'outskirts': null,
          'areas': [
            for (var i = 1; i <= extraAreas; i++)
              {'name': 'حي $i', 'fee': 6000, 'returnFee': 500, 'isAgreed': false},
            {'name': 'عين كاوة', 'fee': 5500, 'returnFee': 1500, 'isAgreed': false},
          ],
        },
      ],
    };
  }
}

void main() {
  late _PricesApi api;
  late GoRouter router;
  setUp(() {
    api = _PricesApi();
    router = GoRouter(
      routes: [GoRoute(path: '/', builder: (_, _) => const PricesScreen())],
    );
    addTearDown(router.dispose);
  });
  Future<void> open(WidgetTester tester, Json user, {int member = 1}) async {
    final now = MemberNow.fromJson({...user['current'] as Json, 'memberId': member});
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(320, 900);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiProvider.overrideWithValue(api),
          nowProvider.overrideWithValue(now),
          workplaceProvider.overrideWithValue(member),
        ],
        child: DahabApp(title: 'المتجر', router: router),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('منع القراءة قبل أي استعلام حتى مع صلاحية التصدير', (tester) async {
    await open(tester, me(job: 'accountant', powers: ['exports.download']));
    expect(api.requests, isEmpty);
    expect(find.byType(DownloadAction), findsNothing);
    expect(find.text('لا يمكنك عرض الأسعار في هذا الحساب.'), findsOneWidget);
  });

  testWidgets('التنزيل والاستعلام يتبعان المتجر وتختفي خيارات الحساب السابق', (tester) async {
    await tester.runAsync(loadFonts);
    await open(tester, me());
    expect(api.requests.single, {'storeId': 1});
    expect(find.text('3,000'), findsOneWidget);
    expect(find.text('0'), findsOneWidget);
    expect(find.text('الأطراف · غير مسعّرة'), findsOneWidget);
    expect(find.text('سعر متفق عليه'), findsOneWidget);
    expect(find.textContaining('أقرب انتهاء'), findsOneWidget);
    await tester.tap(find.text('المنصور'));
    await tester.pumpAndSettle();
    expect(api.requests.last, {'storeId': 2});
    expect(find.text('4,000'), findsOneWidget);
    expect(find.text('3,000'), findsNothing);
    final action = tester.widget<DownloadAction>(find.byType(DownloadAction));
    expect(action.file, 'my-prices');
    expect(action.filters, {'storeId': 2});
    await open(tester, me(job: 'accountant', powers: ['fee.read']), member: 2);
    expect(api.requests.last, {'storeId': 1});
    expect(find.byType(DownloadAction), findsNothing);
    expect(find.text('المنصور'), findsNothing);
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('تطبيع البحث وحساب الاستثناء دون خصم الراجع أو استعلام آخر', (tester) async {
    await tester.runAsync(loadFonts);
    await open(tester, me());
    Future<void> search(String value) async {
      await tester.enterText(find.byType(TextField), value);
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pumpAndSettle();
    }

    await search('اربيل');
    expect(find.text('المركز'), findsOneWidget);
    await search('عَيْن کاوه');
    expect(find.text('المركز'), findsNothing);
    expect(find.text('عين كاوة'), findsOneWidget);
    expect(find.text('1,500'), findsOneWidget);
    await tester.ensureVisible(find.text('عين كاوة'));
    await tester.tap(find.text('عين كاوة'));
    await tester.pumpAndSettle();
    final amount = find.descendant(of: find.byType(AppField), matching: find.byType(TextField));
    await tester.enterText(amount, '٢٠٠٠٠');
    await tester.pumpAndSettle();
    expect(find.text('14,500'), findsOneWidget);
    await tester.enterText(amount, '5000');
    await tester.pumpAndSettle();
    expect(find.text('الفرق عليك'), findsOneWidget);
    expect(find.text('500'), findsOneWidget);
    expect(api.requests, hasLength(1));
    expect(tester.takeException(), isNull);
  });

  testWidgets('قائمة طويلة تبني المناطق المرئية فقط وتبحث في جميع أسعار المتجر', (tester) async {
    api.extraAreas = 500;
    await open(tester, me());
    expect(find.text('حي 500', skipOffstage: false), findsNothing);
    expect(find.byType(AmountLine, skipOffstage: false).evaluate().length, lessThan(50));
    await tester.enterText(find.byType(TextField), 'حي 500');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.byWidgetPredicate((w) => w is Text && w.data == 'حي 500'), findsOneWidget);
    expect(find.text('6,000'), findsOneWidget);
    expect(api.requests, hasLength(1));
  });
}
