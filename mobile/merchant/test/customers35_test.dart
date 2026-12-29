import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/business_list.dart';
import 'package:merchant/business/customers.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';

const _customer = {
  'name': 'مريم حسن',
  'phone': '07705550121',
  'governorate': 'basra',
  'areaName': 'الزبير',
  'orders': 18,
  'arrived': 14,
  'returned': 3,
  'lastNumber': '260000001',
  'lastAt': '2026-12-26T07:00:00Z',
};

class _Api extends Api {
  _Api() : super(address: 'https://server.test');
  final requests = <Map<String, Object?>>[];

  @override
  Future<Json> get(String path, [Map<String, Object?> query = const {}]) async {
    if (path == '/health') return {'isTraining': isTraining};
    expect(path, '/merchant-app/customer-list');
    requests.add(query);
    if (query.containsKey('cursor')) {
      return {
        'items': [
          {..._customer, 'name': null, 'phone': '07705550122', 'lastNumber': '260000002'},
        ],
        'nextCursor': null,
      };
    }
    return {
      'items': [_customer],
      'nextCursor': 7,
    };
  }
}

void main() {
  late _Api api;
  late GoRouter router;
  BusinessList? history;

  setUp(() {
    api = _Api();
    history = null;
    router = GoRouter(
      routes: [
        GoRoute(path: '/', builder: (_, _) => const CustomersScreen()),
        GoRoute(
          path: '/orders/:number',
          builder: (_, state) => Text(state.pathParameters['number']!),
        ),
        GoRoute(
          path: '/business/list',
          builder: (_, state) {
            history = state.extra! as BusinessList;
            return Text(history!.title);
          },
        ),
      ],
    );
    addTearDown(router.dispose);
  });

  Future<void> open(WidgetTester tester, Json user, {int memberId = 1}) async {
    final now = MemberNow.fromJson({...user['current'] as Json, 'memberId': memberId});
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(320, 960);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiProvider.overrideWithValue(api),
          workplaceProvider.overrideWithValue(memberId),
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

  testWidgets('البحث والتصدير والصفحة التالية تتبع الاسم أو الهاتف وتُمسح عند تبديل العضوية', (
    tester,
  ) async {
    await tester.runAsync(loadFonts);
    await open(tester, me());
    expect(api.requests.single, isEmpty);
    expect(find.text('18'), findsOneWidget);
    expect(find.text('14'), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
    await search(tester, ' مريم ');
    expect(api.requests.last, {'q': 'مريم'});
    final download = tester.widget<DownloadAction>(find.byType(DownloadAction));
    expect(download.file, 'my-customers');
    expect(download.filters, {'q': 'مريم'});
    await tester.tap(find.text('عرض المزيد من الزبائن'));
    await tester.pumpAndSettle();
    expect(api.requests.last, {'q': 'مريم', 'cursor': 7});
    expect(find.text(formatPhone('07705550122')), findsOneWidget);
    await search(tester, '07705550121');
    expect(api.requests.last, {'q': '07705550121'});
    await open(tester, me(job: 'viewer', powers: []), memberId: 2);
    expect(api.requests.last, isEmpty);
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, isEmpty);
    expect(find.byTooltip('تنزيل'), findsNothing);
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });

  testWidgets('المحاسب الذي يملك تنزيل الملفات لا يقرأ الزبائن', (tester) async {
    await open(tester, me(job: 'accountant', powers: ['exports.download']));
    expect(api.requests, isEmpty);
    expect(find.byType(TextField), findsNothing);
    expect(find.byTooltip('تنزيل'), findsNothing);
  });

  testWidgets('رقم آخر شحنة يفتحها والسجل يحمل الهاتف والعضوية خارج الرابط', (tester) async {
    await tester.runAsync(loadFonts);
    await open(tester, me(), memberId: 11);
    await tester.tap(find.text('آخر شحنة 260000001'));
    await tester.pumpAndSettle();
    expect(find.text('260000001'), findsOneWidget);
    router.pop();
    await tester.pumpAndSettle();
    await tester.tap(find.text('سجل الشحنات'));
    await tester.pumpAndSettle();
    expect(history?.memberId, 11);
    expect(history?.filters, {'q': '07705550121'});
    expect(router.state.uri.query, isEmpty);
  });
}
