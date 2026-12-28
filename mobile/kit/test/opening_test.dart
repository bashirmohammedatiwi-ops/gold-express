import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('فُتح بلا إنترنت: الخطأ وزر الإعادة في وسط الشاشة، لا تحت الساعة', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: themeOf(Brightness.light),
        home: Opening(const AsyncError(ApiFailure.offline, StackTrace.empty), onRetry: () {}),
      ),
    );
    final middle = tester.getCenter(find.byType(Scaffold)).dy;
    expect(tester.getRect(find.text(ApiFailure.offline.message)).top, greaterThan(middle - 100));
    expect(tester.getRect(find.byType(AppButton)).bottom, lessThan(middle + 100));
  });

  testWidgets('الساعة والبطارية فاتحة فوق رأس الشاشة الأزرق، في أندرويد وآيفون', (tester) async {
    FlutterSecureStorage.setMockInitialValues({});
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiProvider.overrideWithValue(
            Api(
              address: 'https://server.test',
              client: MockClient((_) async => http.Response('', 503)),
            ),
          ),
        ],
        child: DahabApp(
          title: 'ذهب',
          router: RouterConfig(
            routerDelegate: _OneScreen(),
            routeInformationParser: null,
            routeInformationProvider: null,
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final style = SystemChrome.latestStyle!;
    expect(style.statusBarIconBrightness, Brightness.light);
    expect(style.statusBarBrightness, Brightness.dark);
  });
}

class _OneScreen extends RouterDelegate<Object> with ChangeNotifier {
  @override
  Widget build(BuildContext context) => const Scaffold(body: Text('الشاشة'));
  @override
  Future<bool> popRoute() async => false;
  @override
  Future<void> setNewRoutePath(Object configuration) async {}
}
