import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/business_list.dart';
import 'package:merchant/business/customers.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';

class _DirectoryApi extends Api {
  _DirectoryApi(this.phone) : super(address: 'https://server.test');
  final String phone;
  final queries = <Map<String, Object?>>[];

  @override
  Future<Json> get(String path, [Map<String, Object?> query = const {}]) async {
    if (path == '/health') return {'isTraining': isTraining};
    expect(path, '/merchant-app/customer-list');
    queries.add(query);
    return {
      'items': [
        {
          'name': 'زبون تجريبي',
          'phone': phone,
          'governorate': 'basra',
          'areaName': 'الزبير',
          'orders': 19,
          'arrived': 15,
          'returned': 4,
          'lastNumber': '260000009',
          'lastAt': '2026-12-26T07:00:00Z',
        },
      ],
      'nextCursor': null,
    };
  }
}

void main() {
  late _DirectoryApi api;
  late GoRouter router;
  Future<void> open(WidgetTester tester, String phone) async {
    api = _DirectoryApi(phone);
    router = GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => const CustomersScreen()),
        GoRoute(
          path: '/business/list',
          builder: (_, state) => Text((state.extra! as BusinessList).title),
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.runAsync(loadFonts);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(320, 960);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    final now = MemberNow.fromJson(me()['current'] as Json);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiProvider.overrideWithValue(api),
          workplaceProvider.overrideWithValue(now.memberId),
          nowProvider.overrideWithValue(now),
        ],
        child: DahabApp(title: 'المتجر', router: router),
      ),
    );
    await tester.pumpAndSettle();
  }

  Future<void> search(WidgetTester tester, String query) async {
    await tester.enterText(find.byType(TextField), query);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
  }

  testWidgets('تطابق البحث والتصدير والسجل مع بقاء نص الهاتف بعد الرجوع', (tester) async {
    await open(tester, '07705550123');
    await search(tester, '٥٥٥');
    expect(api.queries, hasLength(1));
    expect(find.byType(DownloadAction), findsNothing);
    expect(find.text('اكتب أربعة أرقام على الأقل من الهاتف.'), findsOneWidget);
    await search(tester, '۵۵۵ ۰۱۲۳');
    expect(api.queries.last, {'q': '5550123'});
    const raw = '+٩٦٤ (٧٧٠) ٥٥٥-٠١٢٣';
    await search(tester, raw);
    expect(api.queries.last, {'q': '07705550123'});
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, api.queries.last);
    await tester.tap(find.text('سجل الشحنات'));
    await tester.pumpAndSettle();
    expect(find.text('شحنات زبون تجريبي'), findsOneWidget);
    expect(router.state.uri.query, isEmpty);
    router.pop();
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, raw);
    await search(tester, '00964 770 555 0123');
    expect(api.queries, hasLength(3));
  });

  testWidgets('ينسخ الرقم عند الطلب فقط ولا يُنسخ الاسم معه', (tester) async {
    final copied = <String>[];
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method == 'Clipboard.setData') copied.add((call.arguments as Map)['text'] as String);
      return null;
    });
    addTearDown(() => messenger.setMockMethodCallHandler(SystemChannels.platform, null));
    await open(tester, '07705550123');
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.pumpAndSettle();
    expect(copied, isEmpty);
    await tester.tap(find.byTooltip('نسخ هاتف الزبون'));
    await tester.pumpAndSettle();
    expect(copied, ['07705550123']);
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('الرقم المحجوب لا يفتح بحثاً جزئياً ولا يُنسخ', (tester) async {
    await open(tester, '0770•••0123');
    expect(find.text('الهاتف غير متاح'), findsOneWidget);
    expect(find.byTooltip('نسخ هاتف الزبون'), findsNothing);
    expect(find.text('سجل الشحنات'), findsNothing);
    expect(find.text('آخر شحنة 260000009'), findsOneWidget);
  });
}
