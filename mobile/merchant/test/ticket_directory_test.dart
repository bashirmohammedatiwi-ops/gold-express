import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);
  const path = 'GET /shipments/260000001/help';
  Future<void> open(WidgetTester tester, FakeServer server, {bool large = false}) async {
    await tester.runAsync(loadFonts);
    tester.view
      ..physicalSize = const Size(320, 1400)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    if (large) tester.platformDispatcher.textScaleFactorTestValue = 1.6;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    final target = find.text(text).first;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  /// المساعدة في «المزيد»، ومن له رئيسية يفتحه من رأسها
  Future<void> openHelp(WidgetTester tester) async {
    await tap(tester, 'المزيد');
    await tap(tester, 'المساعدة');
  }

  /// صفحة الطلب من قائمة الطلبات
  Future<void> openOrder(WidgetTester tester) async {
    await tap(tester, 'الطلبات');
    await tap(tester, 'مريم حسن');
  }

  const attention = 'GET /tickets/attention';

  testWidgets('مواضيع الرسائل بكلمة الطلب، كعناوينها تحتها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /tickets': (_) => page([
        ticket(over: {'title': 'شحنة تالفة أو ناقصة'}),
      ]),
    });
    await open(tester, server, large: true);
    await openHelp(tester);
    await tester.tap(find.byTooltip('كل رسائلك'));
    await tester.pumpAndSettle();
    expect(find.text('طلب تالف أو ناقص'), findsNWidgets(2));
    expect(find.textContaining('شحنة'), findsNothing);
  });

  testWidgets('مركز المساعدة وحده يقرأ العد الكلي ويفتح الأقدم دون تكرار الطلبات', (tester) async {
    final first = ticket(status: 'waiting', over: {'id': 8, 'title': 'سؤال الفرع'});
    final answered = ticket(status: 'solved', over: {'id': 9, 'title': 'مراجعة موعد'});
    final latest = ticket(over: {'id': 82, 'title': 'طلب حديث'});
    var replied = false;
    final server = FakeServer({
      'GET /me': (_) => me(),
      attention: (_) => {
        'waiting': replied ? 0 : 1,
        'solved': 57,
        'items': [if (!replied) first, answered, answered],
      },
      'GET /tickets': (_) => page([latest, answered]),
      'GET /tickets/8': (_) => replied ? ticket(over: {'id': 8}) : first,
      'POST /tickets/8/steps': (_) {
        replied = true;
        return ticket(over: {'id': 8});
      },
    });
    await open(tester, server, large: true);
    expect(server.allTo(attention), isEmpty);
    await openHelp(tester);
    expect(server.allTo(attention), hasLength(1));
    expect(find.text('57'), findsOneWidget);
    expect(find.text('سؤال الفرع'), findsOneWidget);
    expect(find.text('مراجعة موعد'), findsOneWidget);
    expect(find.text('طلب حديث'), findsOneWidget);
    expect(tester.takeException(), isNull);
    await tap(tester, 'ننتظر ردك · افتحها');
    expect(server.allTo('GET /tickets/8'), isNotEmpty);
    await tester.enterText(find.byType(TextField), 'أرجو اعتماد الموعد.');
    await tester.pump();
    await tester.tap(find.byTooltip('أرسل'));
    await tester.pumpAndSettle();
    expect(replied, isTrue);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(server.allTo(attention).length, greaterThan(1));
    expect(find.text('سؤال الفرع'), findsNothing);
    expect(find.text('مراجعة موعد'), findsOneWidget);
    expect(find.text('أجبنا عنها · اقرأ الجواب'), findsOneWidget);
    final add = find.byTooltip('مشكلة في طلب');
    await tester.ensureVisible(add);
    await tester.pumpAndSettle();
    await tester.tap(add);
    await tester.pumpAndSettle();
    expect(find.text('أي طلب؟'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('العودة من الطلب تجلب حالة جديدة ولو لم يرد الموظف', (tester) async {
    var waiting = true;
    final first = ticket(status: 'waiting');
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      attention: (_) => {
        'waiting': waiting ? 1 : 0,
        'solved': 0,
        'items': [if (waiting) first],
      },
      'GET /tickets/31': (_) => first,
    });
    await open(tester, server);
    await openHelp(tester);
    await tap(tester, 'ننتظر ردك · افتحها');
    waiting = false;
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(server.allTo(attention).length, greaterThan(1));
    expect(find.text('ننتظر ردك · افتحها'), findsNothing);
  });

  testWidgets('رفض عرض الطلبات يحجب البيانات حتى لو وصلت المعاينة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      attention: (_) => {
        'waiting': 1,
        'solved': 0,
        'items': [ticket(status: 'waiting')],
      },
      'GET /tickets': (_) => const Refusal(403, 'forbidden', 'غير متاح'),
    });
    await open(tester, server);
    await openHelp(tester);
    expect(find.text('تعذّر عرض رسائلك في الحساب الحالي.'), findsOneWidget);
    expect(find.text('أين طلبي'), findsNothing);
    expect(find.text('ننتظر ردك · افتحها'), findsNothing);
  });

  testWidgets('أسباب الشحنة بالترتيب وضمن العمل، ولا يظهر طلب لشحنة أخرى أو كشف', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments/260000001': (_) => pickedUp(),
      path: (_) => {
        'problems': ['other', 'damaged', 'person', 'wrong_line', 'unknown'],
        'tickets': [
          ticket(over: {'title': 'طلب بعيد', 'number': '260000099'}),
          ticket(over: {'title': 'كشف بعيد', 'payoutId': 1}),
          ticket(status: 'waiting'),
        ],
      },
      'GET /tickets/31': (_) => ticket(status: 'waiting'),
    });
    await open(tester, server, large: true);
    await openOrder(tester);
    expect(server.allTo(path), isEmpty);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    expect(server.allTo(path), hasLength(1));
    expect(find.text('طلب بعيد'), findsNothing);
    expect(find.text('كشف بعيد'), findsNothing);
    expect(find.text('ننتظر ردك'), findsOneWidget);
    expect(find.text('ضاع أو تأخر'), findsNothing);
    expect(find.text('وصل تالفاً'), findsNothing);
    expect(find.text('مبلغ الطلب غير صحيح'), findsNothing);
    expect(find.text('شيء آخر'), findsOneWidget);
    expect(find.text('شكوى على شخص'), findsOneWidget);
    expect(tester.widgetList<ChoiceTile>(find.byType(ChoiceTile)).map((tile) => tile.label), [
      'شيء آخر',
      'شكوى على شخص',
    ]);
    await tap(tester, 'أين طلبي');
    expect(find.textContaining('راجع سؤال الفريق'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('السبب المفتوح يذهب إلى محادثته فقط ولا يربط شكوى شخصية أو طلباً مغلقاً', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => pickedUp(),
      path: (_) => {
        'problems': ['late', 'person', 'damaged', 'other'],
        'tickets': [
          ticket(status: 'waiting'),
          ticket(status: 'closed', over: {'id': 19}),
        ],
        'existing': [
          {'problem': 'late', 'id': 31},
          {'problem': 'person', 'id': 31},
          {'problem': 'damaged', 'id': 42},
          {'problem': 'other', 'id': 19},
        ],
      },
      'GET /tickets/31': (_) => ticket(status: 'waiting'),
    });
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    expect(find.text('تابع رسالة 31'), findsOneWidget);
    expect(find.text('تابع رسالة 19'), findsNothing);
    expect(find.text('تابع رسالة 42'), findsNothing);
    await tap(tester, 'ضاع أو تأخر');
    expect(find.textContaining('راجع سؤال الفريق'), findsOneWidget);
    expect(server.allTo('POST /tickets'), isEmpty);
  });

  testWidgets('الرجوع إلى سبب آخر يفصل الصورة والنص ويسمح بتحرير اقتراح الطلب', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => pickedUp(),
      path: (_) => {
        'problems': ['damaged', 'other', 'missing_piece'],
        'tickets': <Json>[],
      },
      'POST /photos': (_) => photo(1),
      'POST /tickets': (_) => {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
    })..camera.add(TakenPhoto(pixel));
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    await tap(tester, 'وصل تالفاً');
    expect(find.text('الصور المرفوعة: 0 من 2'), findsOneWidget);
    await tap(tester, 'صوّر');
    expect(find.text('الصور المرفوعة: 1 من 2'), findsOneWidget);
    await tester.enterText(find.byType(TextField), 'شرح التلف');
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await tap(tester, 'قطعة ناقصة');
    expect(find.text('شرح التلف'), findsNothing);
    expect(find.byTooltip('احذف الصورة 1'), findsNothing);
    expect(find.text('صوّر'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await tap(tester, 'شيء آخر');
    await tap(tester, 'متى يصل الطلب؟');
    expect(tester.widget<TextField>(find.byType(TextField)).controller!.text, 'متى يصل الطلب؟');
    await tester.enterText(find.byType(TextField), 'متى يصل الطلب إلى الزبون؟');
    await tester.pumpAndSettle();
    await tap(tester, 'أرسل المشكلة');
    final sent = server.lastTo('POST /tickets');
    expect(server.queries['POST /tickets']?['statusChangedAt'], '2026-12-26T07:00:00Z');
    expect(sent['problem'], 'other');
    expect(sent['number'], '260000001');
    expect(sent['text'], 'متى يصل الطلب إلى الزبون؟');
    expect(sent['photoIds'], isEmpty);
  });

  testWidgets('قبل الاستلام يرسل موظف الخدمة طلباً آخر مرتبطاً برقم الشحنة ونصه فقط', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments/260000001': (_) => shipmentFile(over: {'mayEdit': false}),
      path: (_) => {
        'problems': ['other'],
        'tickets': <Json>[],
      },
      'POST /tickets': (_) => {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'رسائلك عن هذا الطلب');
    expect(find.textContaining('لم نستلم هذا الطلب'), findsOneWidget);
    expect(tester.widgetList<ChoiceTile>(find.byType(ChoiceTile)).map((tile) => tile.label), [
      'شيء آخر',
    ]);
    await tap(tester, 'شيء آخر');
    expect(
      tester.widget<AppButton>(find.widgetWithText(AppButton, 'أرسل المشكلة')).onPressed,
      isNull,
    );
    await tester.enterText(find.byType(TextField), '  أريد تحديد موعد الاستلام  ');
    await tester.pumpAndSettle();
    await tap(tester, 'أرسل المشكلة');
    final sent = server.allTo('POST /tickets').single;
    expect(sent['problem'], 'other');
    expect(sent['number'], '260000001');
    expect(sent['text'], 'أريد تحديد موعد الاستلام');
    expect(sent['payoutId'], isNull);
    expect(sent['photoIds'], isEmpty);
    expect(find.text('وصلتنا رسالتك'), findsOneWidget);
  });

  testWidgets('عند ضياع الرد يحتفظ بالنص ومعرّف المحاولة ويعيدها باختيار الموظف', (tester) async {
    var posts = 0;
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments/260000001': (_) => pickedUp(),
      path: (_) => throw http.ClientException('offline'),
      'POST /tickets': (_) => ++posts == 1
          ? throw http.ClientException('offline')
          : {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    await tap(tester, 'ضاع أو تأخر');
    await tester.enterText(find.byType(TextField), 'لم تصل بعد');
    await tap(tester, 'أرسل المشكلة');
    expect(find.textContaining('تعذر الاتصال'), findsOneWidget);
    expect(find.text('لم تصل بعد'), findsOneWidget);
    expect(posts, 1);
    await tap(tester, 'أرسل المشكلة');
    final attempts = server.allTo('POST /tickets');
    expect(attempts, hasLength(2));
    expect(attempts.first, attempts.last);
    expect(find.text('وصلتنا رسالتك'), findsOneWidget);
  });

  testWidgets('التغيّر قبل الإرسال يعيد عرض الأسباب المتاحة دون إرسال المسودة القديمة', (
    tester,
  ) async {
    var changed = false;
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments/260000001': (_) => pickedUp(
        over: changed
            ? {'title': 'سُلّمت', 'place': 'arrived', 'statusChangedAt': '2026-12-26T08:00:00Z'}
            : {},
      ),
      path: (_) => {
        'problems': [if (!changed) 'late', 'other'],
        'tickets': <Json>[],
      },
    });
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    await tap(tester, 'ضاع أو تأخر');
    changed = true;
    await tap(tester, 'أرسل المشكلة');
    expect(server.allTo('POST /tickets'), isEmpty);
    expect(find.text('ضاع أو تأخر'), findsNothing);
    expect(find.text('شيء آخر'), findsOneWidget);
    expect(server.allTo(path), hasLength(2));
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
  });

  testWidgets('التصفية تحتفظ بالتحميل عند فراغ الصفحة ويبحث بالعربية في الصفحات الجديدة', (
    tester,
  ) async {
    var calls = 0;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /tickets': (_) => ++calls == 1
          ? {
              'items': [ticket(status: 'closed')],
              'nextCursor': 31,
            }
          : page([
              ticket(status: 'waiting', over: {'id': 26, 'title': 'مراجعة التسليم'}),
            ]),
    });
    await open(tester, server);
    await openHelp(tester);
    await tap(tester, 'كل رسائلك');
    expect(find.byType(DownloadAction), findsOneWidget);
    await tap(tester, 'ننتظر ردك');
    expect(find.byType(DownloadAction), findsNothing);
    expect(find.textContaining('نبحث فيما عرضناه وحده'), findsOneWidget);
    await tap(tester, 'عرض الأقدم');
    expect(server.queries['GET /tickets'], {'cursor': '31'});
    await tester.enterText(find.byType(TextField), '٢٦');
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.textContaining('رسالة 26'), findsOneWidget);
    expect(find.textContaining('رسالة 31'), findsNothing);
    await tester.tap(find.byTooltip('إلغاء التصفية'));
    await tester.pumpAndSettle();
    expect(find.textContaining('رسالة 31'), findsOneWidget);
    expect(find.byType(DownloadAction), findsOneWidget);
    expect(calls, 2);
  });
}
