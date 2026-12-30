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
  final queries = <Map<String, Object?>>[];
  List<Json> history = [];
  Completer<Json>? historyDelay;
  bool usedDuringDownload = false;

  @override
  Future<Json> get(String path, [Map<String, Object?> query = const {}]) async {
    if (path == _path) {
      queries.add(query);
      if (offline) throw ApiFailure.offline;
      if (historyDelay case final waiting?) return waiting.future;
      return {'batches': history};
    }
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
    if (usedDuringDownload) {
      history = [
        {...history.single, 'remaining': 0},
      ];
      throw const ApiFailure(409, 'all_used', 'استُخدمت كل الملصقات');
    }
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
          nowProvider.overrideWithValue(
            storeId == null
                ? MemberNow.fromJson({...me()['current'] as Json, 'stores': <Json>[]})
                : _member(job),
          ),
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

  testWidgets('يبدأ الإصدار بالمقاس المستطيل ويغيّر المقاس دون إصدار دفعة أخرى', (tester) async {
    await start(tester);
    expect(find.textContaining('QR والباركود Code 128'), findsOneWidget);
    for (final size in ['10 × 10', '10 × 15']) {
      expect(tester.widget<Text>(find.text(size)).textDirection, TextDirection.ltr);
    }
    await _tap(tester, 'مراجعة الإصدار');
    await _tap(tester, 'تأكيد الإصدار والتنزيل');
    final request = api.requests.single;
    expect(request.containsKey('paper'), isFalse);
    final path = '$_path/${request['requestId']}';
    expect(api.downloads.single, (path, 'label'));
    await _tap(tester, '10 × 10');
    await _tap(tester, 'إعادة تنزيل الملصقات');
    expect(api.downloads.last, (path, 'square'));
    expect(api.requests, hasLength(1));
    expect(tester.takeException(), isNull);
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
    await _tap(tester, '10 × 10');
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
    expect(api.downloads.single, (path, 'square'));
    await _tap(tester, '10 × 15');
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

  const id = 'a3f48cc2-bd0e-49d7-bcb6-421f8262992d';
  const createdAt = '2026-12-21T09:23:00Z';
  const partial = {'requestId': id, 'createdAt': createdAt, 'count': 10, 'remaining': 7};
  testWidgets('دفعاتي عند الطلب للمتجر فقط ويعاد تنزيل المتبقي دون إصدار', (tester) async {
    await start(tester, job: 'store_manager');
    expect(api.queries, isEmpty);
    api.history = [
      partial,
      {
        ...partial,
        'requestId': '87aaea11-42c6-4f00-99e6-840ca21b7a97',
        'remaining': 0,
        'createdAt': '2026-12-20T09:23:00Z',
      },
    ];
    await _tap(tester, 'دفعاتي السابقة');
    expect(api.queries.single, {'storeId': 1});
    expect(find.text(formatMoment(createdAt)), findsOneWidget);
    expect(find.text('الإجمالي 10'), findsNWidgets(2));
    expect(find.text('المستعمل 3'), findsOneWidget);
    expect(find.text('المتبقي 7'), findsOneWidget);
    expect(find.text('استُخدمت بالكامل'), findsOneWidget);
    expect(find.textContaining('تنزيل المتبقي'), findsOneWidget);
    await _tap(tester, '10 × 10');
    await _tap(tester, 'تنزيل المتبقي · مربّع');
    expect(api.downloads.single, ('$_path/$id', 'square'));
    expect(find.text('تعذّر تحميل الملف'), findsOneWidget);
    await _tap(tester, '10 × 15');
    await _tap(tester, 'تنزيل المتبقي · مستطيل');
    expect(api.downloads.last, ('$_path/$id', 'label'));
    expect(api.requests, isEmpty);
    await _tap(tester, 'رجوع إلى الإصدار');
    api.history = [];
    await _tap(tester, 'دفعاتي السابقة');
    expect(api.queries, hasLength(2));
    expect(find.textContaining('لم تصدر ملصقات'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('استعمال آخر ملصق قبل التنزيل يحدّث الدفعة ولا يصدر أرقاماً', (tester) async {
    await start(tester, storeId: null);
    api.history = [
      {...partial, 'remaining': 1},
    ];
    api.usedDuringDownload = true;
    await _tap(tester, 'دفعاتي السابقة');
    expect(api.queries.single, isEmpty);
    await _tap(tester, 'تنزيل المتبقي · مستطيل');
    expect(api.queries, hasLength(2));
    expect(find.text('المستعمل 10'), findsOneWidget);
    expect(find.textContaining('تنزيل المتبقي'), findsNothing);
    expect(api.requests, isEmpty);
  });

  testWidgets('بعد فشل القراءة يعرض عشرين دفعة فقط ثم يحدّث دون تسجيل إصدار', (tester) async {
    await start(tester, storeId: 2);
    api.offline = true;
    await _tap(tester, 'دفعاتي السابقة');
    expect(api.queries.single, {'storeId': 2});
    api.offline = false;
    api.history = [
      for (var i = 0; i < 21; i++)
        {...partial, 'requestId': 'a3f48cc2-bd0e-49d7-bcb6-${100000000000 + i}', 'count': i + 10},
    ];
    await _tap(tester, 'إعادة المحاولة');
    expect(find.text('المتبقي 7'), findsNWidgets(20));
    expect(find.text('الإجمالي 30'), findsNothing);
    api.history = [];
    final refresh = find.byTooltip('تحديث الدفعات');
    await tester.ensureVisible(refresh);
    await tester.pumpAndSettle();
    await tester.tap(refresh);
    await tester.pumpAndSettle();
    expect(find.text('المتبقي 7'), findsNothing);
    expect(api.requests, isEmpty);
    expect(tester.takeException(), isNull);
  });

  testWidgets('تغيير العضوية أثناء تحميل الأرشيف يستبعد الرد السابق', (tester) async {
    await start(tester);
    final delayed = Completer<Json>();
    api.historyDelay = delayed;
    final button = find.text('دفعاتي السابقة');
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    await tester.tap(button);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 450));
    expect(api.queries, hasLength(1));
    member = 2;
    container.invalidate(workplaceProvider);
    delayed.complete({
      'batches': [partial],
    });
    await tester.pumpAndSettle();
    expect(find.text('المتبقي 7'), findsNothing);
    expect(find.textContaining('أعد فتح الدفعات'), findsOneWidget);
    expect(api.downloads, isEmpty);
    expect(tester.takeException(), isNull);
  });
}
