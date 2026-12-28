import 'dart:convert';
import 'dart:ui';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  testWidgets('شريط التدريب يعرض ما كان سيصل الهاتف، والشاشة تبقى تحته', (tester) async {
    FlutterSecureStorage.setMockInitialValues({});
    final messages = [
      {'to': '07821000030', 'text': 'رمز الدخول 482913', 'at': '2026-12-26T18:00:00.000Z'},
    ];
    final api = Api(
      address: 'https://server.test',
      client: MockClient((_) async => http.Response.bytes(utf8.encode(jsonEncode(messages)), 200)),
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [apiProvider.overrideWithValue(api)],
        child: MaterialApp(
          theme: themeOf(Brightness.light),
          home: const TrainingFrame(child: Text('الشاشة')),
        ),
      ),
    );
    expect(find.text('رمز الدخول 482913'), findsNothing);
    await tester.tap(find.text('رسائل الهواتف'));
    await tester.pumpAndSettle();
    expect(find.text('رمز الدخول 482913'), findsOneWidget);
    expect(find.text('الشاشة'), findsOneWidget);
    await tester.tap(find.text('إخفاء الرسائل'));
    await tester.pumpAndSettle();
    expect(find.text('رمز الدخول 482913'), findsNothing);
  });

  testWidgets('المتصفح يسأل عن التركيز قبل رسم الشاشة، فلا يقع خطأ', (tester) async {
    FlutterSecureStorage.setMockInitialValues({});
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: themeOf(Brightness.light),
          builder: (_, child) => TrainingFrame(child: child!),
          home: const Material(child: TextField()),
        ),
      ),
      phase: EnginePhase.build,
    );
    tester.binding.handleViewFocusChanged(
      ViewFocusEvent(
        viewId: tester.view.viewId,
        state: ViewFocusState.focused,
        direction: ViewFocusDirection.forward,
      ),
    );
    expect(tester.takeException(), isNull);
    await tester.pumpAndSettle();
  });

  testWidgets('قارئ الشاشة يقرأ شريط التدريب فوق شاشة التطبيق', (tester) async {
    final semantics = tester.ensureSemantics();
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: themeOf(Brightness.light),
          builder: (_, child) => TrainingFrame(child: child!),
          home: const Scaffold(body: Text('الشاشة')),
        ),
      ),
    );
    expect(find.bySemanticsLabel(RegExp('تدريب. كل ما هنا وهمي')), findsOneWidget);
    expect(find.bySemanticsLabel('الشاشة'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('تطبيق حقيقي أمام سيرفر التدريب يقف، وأمام سيرفره يعمل', (tester) async {
    FlutterSecureStorage.setMockInitialValues({});
    Future<void> open({required bool isTraining}) => tester.pumpWidget(
      ProviderScope(
        key: ValueKey(isTraining),
        overrides: [
          apiProvider.overrideWithValue(
            Api(
              address: 'https://server.test',
              client: MockClient(
                (_) async => http.Response(jsonEncode({'ok': true, 'isTraining': isTraining}), 200),
              ),
            ),
          ),
        ],
        child: MaterialApp(
          theme: themeOf(Brightness.light),
          home: const SameServer(child: Text('الشاشة')),
        ),
      ),
    );
    await open(isTraining: false);
    await tester.pumpAndSettle();
    expect(find.text('الشاشة'), findsOneWidget);
    await open(isTraining: true);
    await tester.pumpAndSettle();
    expect(find.text('الشاشة'), findsNothing);
    expect(find.textContaining('نسخة التدريب'), findsOneWidget);
  });
}
