import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

/// هاتف بنسخة appBuild أمام سيرفر يقبل من oldest وأحدث ما عنده newest
Future<void> open(WidgetTester tester, {int oldest = appBuild, int newest = appBuild}) async {
  FlutterSecureStorage.setMockInitialValues({});
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        apiProvider.overrideWith(
          (ref) => Api(
            address: 'https://server.test',
            onTooOld: ref.read(tooOldProvider.notifier).now,
            client: MockClient((request) async {
              expect(request.headers['x-app-build'], '$appBuild');
              if (request.url.path == '/api/health') {
                final apps = {'oldest': oldest, 'newest': newest, 'url': 'https://dahab.test/app'};
                return http.Response(jsonEncode({'isTraining': false, 'apps': apps}), 200);
              }
              return http.Response.bytes(
                utf8.encode(jsonEncode({'code': 'app_too_old', 'message': 'قديمة'})),
                426,
              );
            }),
          ),
        ),
      ],
      child: MaterialApp(
        theme: themeOf(Brightness.light, Look.route),
        home: UpToDate(
          child: Consumer(
            builder: (_, ref, _) => TextButton(
              onPressed: () => ref.read(apiProvider).get('/orders').ignore(),
              child: const Text('الشاشة'),
            ),
          ),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('نسخة يوجد أحدث منها تكمل وتحتها شريط يُؤجل', (tester) async {
    await open(tester, newest: appBuild + 1);
    expect(find.text('الشاشة'), findsOneWidget);
    await tester.tap(find.text('لاحقاً'));
    await tester.pumpAndSettle();
    expect(find.textContaining('نسخة أحدث'), findsNothing);
    expect(find.text('الشاشة'), findsOneWidget);
  });

  testWidgets('نسخة لم تعد مقبولة تقف ومعها رابط الجديدة', (tester) async {
    await open(tester, oldest: appBuild + 1);
    expect(find.text('الشاشة'), findsNothing);
    expect(find.text('نزّل النسخة الجديدة'), findsOneWidget);
  });

  testWidgets('تطبيق مفتوح منذ أيام يقف حين يرده السيرفر', (tester) async {
    await open(tester);
    await tester.tap(find.text('الشاشة'));
    await tester.pumpAndSettle();
    expect(find.text('حدّث التطبيق لتكمل'), findsOneWidget);
  });
}
