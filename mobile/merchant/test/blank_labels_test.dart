import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/handovers/blank_labels.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';

const _path = '/merchant-app/blank-labels';

class _LabelsApi extends Api {
  _LabelsApi() : super(address: 'https://server.test');
  final requests = <Json>[];
  final downloads = <(String, String)>[];
  Completer<Json>? delay;
  bool offline = false;

  @override
  Future<Json> get(String path, [Map<String, Object?> query = const {}]) async {
    expect(path, '/health');
    return {'isTraining': isTraining};
  }

  @override
  Future<Json> post(String path, [Object body = const <String, Object?>{}]) async {
    expect(path, _path);
    final request = body as Json;
    requests.add(request);
    if (offline) throw ApiFailure.offline;
    if (delay case final pending?) return pending.future;
    return {
      'numbers': [for (var i = 0; i < (request['count'] as int); i++) '${1000000000 + i}'],
    };
  }

  @override
  Future<DownloadedFile> download(String path, Map<String, Object?> query) async {
    downloads.add((path, query['paper'] as String));
    throw const ApiFailure(503, 'no_file', 'تعذّر تحميل الملف');
  }
}

MemberNow _member(String job, {bool held = false}) =>
    MemberNow.fromJson(me(job: job, isHeld: held, powers: [])['current'] as Json);

Future<void> _tap(WidgetTester tester, String label) async {
  final button = find.text(label).last;
  await tester.ensureVisible(button);
  await tester.pumpAndSettle();
  await tester.tap(button);
  await tester.pumpAndSettle();
}

void main() {
  late _LabelsApi api;
  late int member;
  late ProviderContainer container;
  Future<void> start(WidgetTester tester, {int? storeId = 1, String job = 'owner'}) async {
    api = _LabelsApi();
    member = 1;
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (_, _) => Consumer(
            builder: (context, ref, _) => AppScreen(
              title: 'الطباعة',
              children: [
                AppButton('إصدار', onPressed: () => openBlankLabels(context, ref, storeId)),
              ],
            ),
          ),
        ),
      ],
    );
    addTearDown(router.dispose);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(320, 700);
    addTearDown(tester.view.reset);
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.4;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiProvider.overrideWithValue(api),
          nowProvider.overrideWithValue(_member(job)),
          workplaceProvider.overrideWith((ref) => member),
        ],
        child: DahabApp(title: 'الملصقات', router: router),
      ),
    );
    await tester.pumpAndSettle();
    container = ProviderScope.containerOf(tester.element(find.text('إصدار')), listen: false);
    await _tap(tester, 'إصدار');
  }

  test('الإصدار لصاحب الحساب ومدير المتجر النشطين فقط', () {
    expect(mayIssueLabels(_member('owner')), isTrue);
    expect(mayIssueLabels(_member('store_manager')), isTrue);
    expect(mayIssueLabels(_member('order_entry')), isFalse);
    expect(mayIssueLabels(_member('packing')), isFalse);
    expect(mayIssueLabels(_member('owner', held: true)), isFalse);
  });

  testWidgets('لا إصدار من متجر خارج النطاق', (tester) async {
    await start(tester, job: 'store_manager', storeId: 2);
    expect(find.text('إصدار ملصقات فارغة'), findsNothing);
    expect(api.requests, isEmpty);
  });

  testWidgets('تأكيد المتجر والعدد ثم إعادة الطلب نفسه وإعادة التنزيل فقط بعد الإصدار', (
    tester,
  ) async {
    await start(tester);
    expect(find.text('المتجر · الكرادة'), findsOneWidget);
    for (final invalid in ['٠', '101', '1.5']) {
      await tester.enterText(find.byType(TextField), invalid);
      await tester.pumpAndSettle();
      expect(find.text('اختر عدداً من 1 إلى 100'), findsOneWidget);
    }
    await tester.enterText(find.byType(TextField), '٢');
    await tester.pumpAndSettle();
    await _tap(tester, 'A4');
    await _tap(tester, 'مراجعة الإصدار');
    expect(api.requests, isEmpty);
    api.offline = true;
    await _tap(tester, 'تأكيد الإصدار والتنزيل');
    final request = api.requests.single;
    expect(request['requestId'], hasLength(36));
    expect(request['storeId'], 1);
    expect(request['count'], 2);
    expect(api.downloads, isEmpty);
    await _tap(tester, 'إغلاق');
    await _tap(tester, 'إصدار');
    api.offline = false;
    await _tap(tester, 'إعادة المحاولة');
    expect(api.requests, [request, request]);
    final path = '$_path/${request['requestId']}';
    expect(api.downloads.single, (path, 'a4'));
    await _tap(tester, '10 × 15 سم');
    await _tap(tester, 'إعادة تنزيل الملصقات');
    expect(api.downloads.last, (path, 'label'));
    expect(api.requests, hasLength(2));
    expect(tester.takeException(), isNull);
  });

  testWidgets('تبديل العضوية أثناء الإصدار يمنع تنزيل رد الحساب السابق', (tester) async {
    await start(tester);
    await _tap(tester, 'مراجعة الإصدار');
    final pending = Completer<Json>();
    api.delay = pending;
    final button = find.text('تأكيد الإصدار والتنزيل');
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    await tester.pump();
    expect(api.requests, hasLength(1));
    member = 2;
    container.invalidate(workplaceProvider);
    pending.complete({
      'numbers': [for (var i = 0; i < 10; i++) '${1000000000 + i}'],
    });
    await tester.pumpAndSettle();
    expect(api.downloads, isEmpty);
    expect(find.textContaining('تغيّر مكان العمل'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
