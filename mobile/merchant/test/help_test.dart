import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server, {Size? size}) async {
    tester.view
      ..physicalSize = size ?? const Size(400, 1600)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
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

  Future<void> send(WidgetTester tester) async {
    await tester.tap(find.byTooltip('أرسل'));
    await tester.pumpAndSettle();
  }

  AppButton button(WidgetTester tester, String label) =>
      tester.widget<AppButton>(find.widgetWithText(AppButton, label).last);

  Json customerService() => me(job: 'customer_service', powers: const []);

  testWidgets('صاحب الحساب يرى التعويض في الرئيسية، ويقبله من شاشته', (tester) async {
    Json? said;
    Json now() => said == null
        ? compensation()
        : compensation(state: 'paid', over: {'paidAmount': 180000, 'answers': <String>[]});
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /help': (_) => help(decisions: [if (said == null) now()]),
      'GET /compensations/7': (_) => now(),
      'POST /compensations/7/answer': (body) {
        said = body;
        return {'ok': true};
      },
    });
    await open(tester, server);
    await tap(tester, 'قررنا تعويضك 180,000');
    expect(find.text('كانت سليمة عند الاستلام، والتلف حدث عندنا.'), findsOneWidget);
    expect(find.textContaining('بعد القبول تصير البضاعة ملك الشركة.'), findsOneWidget);
    expect(find.textContaining('ولك أن تعترض في الحالين حتى'), findsOneWidget);
    expect(find.text('القيمة التي أعلنتها'), findsOneWidget);
    await tap(tester, 'أقبل 180,000');
    expect(said, {'answer': 'accept', 'note': null});
    expect(find.text('دخل حسابك'), findsWidgets);
    expect(find.text('أعترض'), findsNothing);
  });

  testWidgets('الاعتراض بسبب مكتوب، وخطأ السيرفر يظهر في الشاشة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /help': (_) => help(decisions: [compensation()]),
      'GET /compensations/7': (_) => compensation(),
      'POST /compensations/7/answer': (_) =>
          const Refusal(409, 'already_answered', 'تغيّر هذا التعويض'),
    });
    await open(tester, server);
    await openHelp(tester);
    expect(find.text('9 صباحاً إلى 9 مساءً'), findsOneWidget);
    await tap(tester, 'قررنا تعويضك 180,000');
    await tap(tester, 'أعترض');
    expect(button(tester, 'أرسل الاعتراض').onPressed, isNull);
    await tester.enterText(find.byType(TextField), 'قيمته 220,000');
    await tester.pump();
    await tap(tester, 'أرسل الاعتراض');
    expect(server.lastTo('POST /compensations/7/answer'), {
      'answer': 'object',
      'note': 'قيمته 220,000',
    });
    expect(find.text('تغيّر هذا التعويض'), findsOneWidget);
  });

  testWidgets('شحنة وُجدت بعد تعويضها: يسترجعها أو يحتفظ بالمبلغ', (tester) async {
    final found = compensation(
      state: 'found',
      over: {
        'answers': ['take_back', 'keep'],
        'objectBy': null,
      },
    );
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /help': (_) => help(decisions: [found]),
      'GET /compensations/7': (_) => found,
      'POST /compensations/7/answer': (_) => {'ok': true},
    });
    await open(tester, server);
    await tap(tester, 'وجدنا طلبك بعد تعويضه');
    expect(find.textContaining('يبقى المبلغ لك'), findsOneWidget);
    await tap(tester, 'أسترجع الطلب وأعيد المبلغ');
    expect(server.lastTo('POST /compensations/7/answer'), containsPair('answer', 'take_back'));
  });

  testWidgets('من يفتح المطالبة ولا يرى المال: يعرف القرار وممن الجواب، بلا مبلغ', (tester) async {
    final waiting = compensation(
      over: {'amount': null, 'waitsForName': 'ليان سعد', 'answers': <String>[]},
    );
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: const ['claims.open']),
      'GET /help': (_) => help(decisions: [waiting]),
      'GET /compensations/7': (_) => waiting,
    });
    await open(tester, server);
    await openHelp(tester);
    expect(find.text('ينتظر رد ليان سعد'), findsOneWidget);
    expect(find.text('المال'), findsNothing);
    await tap(tester, 'قررنا تعويضكم');
    expect(find.text('ينتظر رد ليان سعد.'), findsOneWidget);
    expect(find.text('أعترض'), findsNothing);
  });

  testWidgets('وصل تالفاً: يصوّر صورتين، ثم تصل المشكلة ومعها صورتاها', (tester) async {
    var saved = 0;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => pickedUp(),
      'POST /photos': (_) => photo(++saved),
      'GET /photos/1': (_) => pixel,
      'GET /photos/2': (_) => pixel,
      'POST /tickets': (_) => {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(
        over: {
          'photos': [photo(1), photo(2)],
        },
      ),
    })..camera.addAll([TakenPhoto(pixel, takenAt: DateTime(2026, 12, 26)), TakenPhoto(pixel)]);
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    await tap(tester, 'وصل تالفاً');
    expect(find.text('أرسل المشكلة'), findsNothing);
    await tap(tester, 'صوّر');
    expect(server.queries['POST /photos'], contains('takenAt'));
    expect(find.text('صوّر الثانية'), findsOneWidget);
    await tap(tester, 'اختر من صور الهاتف');
    expect(server.queries['POST /photos'], isEmpty);
    expect(server.lastTo('POST /photos')['bytes'], pixel);
    await tester.enterText(find.byType(TextField), 'الشاشة مكسورة');
    await tap(tester, 'أرسل المشكلة');
    final sent = server.lastTo('POST /tickets');
    expect(sent, containsPair('problem', 'damaged'));
    expect(sent, containsPair('text', 'الشاشة مكسورة'));
    expect(sent, containsPair('photoIds', [1, 2]));
    expect(sent['requestId'], hasLength(36));
    expect(find.text('وصلتنا رسالتك'), findsOneWidget);
    expect(find.textContaining('نرد عليك حتى'), findsOneWidget);
    await tester.tap(find.bySemanticsLabel('الصورة 2'));
    await tester.pumpAndSettle();
    expect(find.byType(InteractiveViewer), findsOneWidget);
    expect(server.queries['GET /photos/2'], {'size': 'full'});
  });

  testWidgets('صورة لم تصل تُرسل من جديد بلا تصوير، والمكررة لا تُعد', (tester) async {
    var tries = 0;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => pickedUp(),
      'POST /photos': (_) => ++tries == 1 ? throw http.ClientException('no network') : photo(1),
    })..camera.addAll([TakenPhoto(pixel), TakenPhoto(pixel)]);
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    await tap(tester, 'قطعة ناقصة');
    await tap(tester, 'صوّر');
    expect(find.textContaining('تعذر الاتصال'), findsOneWidget);
    await tap(tester, 'أعد إرسال الصورة');
    await tap(tester, 'صوّر الثانية');
    expect(find.text('هذه الصورة نفسها. صوّر غيرها.'), findsOneWidget);
    await tester.tap(find.byTooltip('احذف الصورة 1'));
    await tester.pumpAndSettle();
    expect(find.text('صوّر'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await tap(tester, 'ضاع أو تأخر');
    expect(button(tester, 'أرسل المشكلة').onPressed, isNotNull);
  });

  testWidgets('خدمة الزبائن: من المساعدة تختار الشحنة، ولا تطالب بما لم يُفتح لها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => customerService(),
      'GET /shipments/260000001': (_) => pickedUp(),
      'POST /tickets': (_) => {'isNew': false, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await openHelp(tester);
    expect(find.text('التعويضات'), findsNothing);
    await tap(tester, 'طلب');
    await tap(tester, 'مريم حسن');
    expect(find.text('ضاع أو تأخر'), findsOneWidget);
    expect(find.text('وصل تالفاً'), findsNothing);
    expect(find.text('مبلغ الطلب غير صحيح'), findsNothing);
    await tap(tester, 'ضاع أو تأخر');
    await tap(tester, 'أرسل المشكلة');
    expect(find.text('كتبت لنا عن هذا من قبل، وهذه رسالتك'), findsOneWidget);
  });

  testWidgets('شحنة لم نستلمها: لا بلاغ عنها، ويكتب عنها من ليس له أن يعدّلها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) =>
          me(job: 'customer_service', powers: const ['changes.request', 'tickets.open']),
      'GET /shipments/260000001': (_) => {...shipmentFile(), 'mayEdit': false},
    });
    await open(tester, server);
    await openOrder(tester);
    expect(find.text('اكتب ما تريده عنه'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await openHelp(tester);
    await tap(tester, 'طلب');
    await tap(tester, 'مريم حسن');
    expect(find.textContaining('لم نستلم هذا الطلب'), findsOneWidget);
    expect(find.text('أرسل المشكلة'), findsNothing);
  });

  testWidgets('الشكوى: على مندوب الشحنة أو غيره، ولا تُرسل فارغة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => customerService(),
      'GET /shipments/260000001': (_) => pickedUp(over: {'courierName': 'كرار عادل'}),
      'POST /tickets': (_) => {'isNew': true, 'ticket': ticket()},
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await openOrder(tester);
    await tap(tester, 'عندي مشكلة في هذا الطلب');
    await tap(tester, 'شكوى على شخص');
    expect(button(tester, 'أرسل الشكوى').onPressed, isNull);
    await tester.enterText(find.byType(TextField), 'تأخر ولم يرد');
    await tester.pump();
    expect(find.text('المندوب كرار عادل'), findsOneWidget);
    await tap(tester, 'أرسل الشكوى');
    expect(server.lastTo('POST /tickets'), containsPair('isCourier', true));
    expect(server.lastTo('POST /tickets'), containsPair('problem', 'person'));
  });

  testWidgets('طلب أجبنا عنه: يقيّمه فينتهي، أو يكتب ما بقي', (tester) async {
    final solved = ticket(
      status: 'solved',
      over: {
        'steps': ['confirm', 'answer'],
      },
    );
    final server = FakeServer({
      'GET /me': (_) => customerService(),
      'GET /tickets': (_) => page([solved]),
      'GET /tickets/31': (_) => solved,
      'POST /tickets/31/steps': (_) => solved,
    });
    await open(tester, server);
    await openHelp(tester);
    await tap(tester, 'أين طلبي');
    expect(find.text('انتهت المشكلة؟'), findsOneWidget);
    await tap(tester, 'نعم، انتهت');
    expect(server.allTo('POST /tickets/31/steps'), isEmpty);
    await tap(tester, 'جيد');
    expect(server.lastTo('POST /tickets/31/steps'), {
      'step': 'confirm',
      'rating': 'good',
      'note': null,
      'sawLine': 1,
    });
    await tap(tester, 'لا، بقي شيء');
    await tester.enterText(find.byType(TextField), 'لم تصل بعد');
    await tester.pump();
    await send(tester);
    expect(server.lastTo('POST /tickets/31/steps'), {
      'step': 'answer',
      'note': 'لم تصل بعد',
      'photoIds': <int>[],
      'sawLine': 1,
    });
  });

  testWidgets('تأخرنا عن موعد القضية: نقولها، ولا نعد بيوم مضى', (tester) async {
    final late = ticket(status: 'in_case', over: {'isLate': true});
    final server = FakeServer({
      'GET /me': (_) => customerService(),
      'GET /tickets': (_) => page([late]),
      'GET /tickets/31': (_) => late,
    });
    await open(tester, server);
    await openHelp(tester);
    await tap(tester, 'أين طلبي');
    expect(find.text('تأخرنا عن الموعد، والإدارة تتابع رسالتك'), findsOneWidget);
  });

  testWidgets('طلب انتهى قبل أيام يُفتح من جديد', (tester) async {
    final closed = ticket(
      status: 'closed',
      over: {
        'steps': ['reopen'],
      },
    );
    final server = FakeServer({
      'GET /me': (_) => customerService(),
      'GET /tickets': (_) => page([closed]),
      'GET /tickets/31': (_) => closed,
      'POST /tickets/31/steps': (_) => ticket(),
    });
    await open(tester, server);
    await openHelp(tester);
    await tap(tester, 'أين طلبي');
    await tap(tester, 'لم تُحل؟ افتحه من جديد');
    await tester.enterText(find.byType(TextField), 'تأخرت ثانية');
    await tester.pump();
    await send(tester);
    expect(server.lastTo('POST /tickets/31/steps'), containsPair('step', 'reopen'));
  });

  testWidgets('ليلاً بخط كبير على هاتف ضيق: كل شاشات المساعدة تُقرأ', (tester) async {
    tester.platformDispatcher
      ..textScaleFactorTestValue = 1.6
      ..platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /help': (_) => help(decisions: [compensation()]),
      'GET /tickets': (_) => page([ticket()]),
      'GET /compensations': (_) => page([compensation()]),
      'GET /compensations/7': (_) => compensation(),
      'GET /shipments/260000001': (_) => pickedUp(),
    });
    await open(tester, server, size: const Size(320, 1400));
    await openHelp(tester);
    await tap(tester, 'التعويضات');
    await tap(tester, 'مريم حسن');
    expect(find.text('أقبل 180,000'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tap(tester, 'طلب');
    await tap(tester, 'مريم حسن');
    await tap(tester, 'ليست بضاعتي');
    expect(find.text('صورة ما وصلك'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
