import 'dart:convert';
import 'dart:io';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';
import 'writing.dart';

void main() {
  setUp(startEmptyPhone);

  /// يُفتح كما يفتحه أندرويد: الرابط كله، باسم البوابة
  Future<void> openFrom(WidgetTester tester, String link, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
      ..devicePixelRatio = 1;
    tester.platformDispatcher.defaultRouteNameTestValue = link;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearDefaultRouteNameTestValue);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  FakeServer server({String? job}) => FakeServer({
    'GET /me': (_) => job == null ? me() : me(job: job, powers: []),
    'GET /shipments/260000001': (_) => shipmentFile(over: {'mayEdit': true}),
  });

  testWidgets('رابط طلب من البوابة يفتح صفحته، والرجوع إلى الطلبات', (tester) async {
    await openFrom(tester, 'https://portal.test/orders/260000001?from=sms', server());
    expect(find.text('طلب رقم 260000001'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.byType(AppTabBar), findsOneWidget);
  });

  testWidgets('ورابط تعديله، ورابط الطلب الجديد واسمه هناك غير اسمه هنا', (tester) async {
    await openFrom(tester, 'https://portal.test/orders/260000001/edit', server());
    expect(find.text('تعديل الطلب'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await openFrom(tester, 'https://portal.test/orders/new', server(job: 'order_entry'));
    expect(fieldOf('هاتف الزبون'), findsOneWidget);
  });

  testWidgets('ما لا شاشة له هنا يفتح أول عمله، لا صفحة خطأ', (tester) async {
    await openFrom(tester, 'https://portal.test/orders/260000001/old/page', server());
    expect(find.text('أين طلباتك الآن'), findsOneWidget);
  });

  testWidgets('أندرويد يفتح له روابط الطلبات وحدها، وباسم البوابة الذي كُتب عند البناء', (_) async {
    final manifest = File('android/app/src/main/AndroidManifest.xml').readAsStringSync();
    final filter = RegExp(
      r'<intent-filter android:autoVerify="true">.*?</intent-filter>',
      dotAll: true,
    ).firstMatch(manifest)![0]!;
    for (final part in [
      'android.intent.action.VIEW',
      'android.intent.category.BROWSABLE',
      'android:scheme="https"',
      r'android:host="${portalHost}"',
      'android:pathPrefix="/orders/"',
    ]) {
      expect(filter, contains(part));
    }
    final gradle = File('android/app/build.gradle.kts').readAsStringSync();
    expect(gradle, contains('manifestPlaceholders["portalHost"] = portalHost'));
  });

  test('البناء يرفض عنوان بوابة فيه منفذ أو مسار، فأندرويد لا يتأكد منه', () {
    final version = jsonDecode(File('../release/contract.jsonl').readAsLinesSync().first)
        .toString()
        .replaceAll(RegExp(r'\D'), '');
    for (final portal in [
      'http://portal.test',
      'https://portal.test:8443',
      'https://portal.test/a',
    ]) {
      final built = Process.runSync(
        '../release/build.sh',
        [version],
        environment: {'PORTAL': portal},
      );
      expect(built.exitCode, 1, reason: portal);
      expect(built.stderr, contains('bad portal'), reason: portal);
    }
  });
}
