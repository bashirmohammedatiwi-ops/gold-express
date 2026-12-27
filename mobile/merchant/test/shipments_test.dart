import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

const _noOrders = {
  ...{'received': 0, 'refused': 0, 'unreached': 0, 'grade': null, 'level': 'none'},
};

void main() {
  setUp(startEmptyPhone);

  Finder field(String label) =>
      find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField));

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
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

  Future<void> write(WidgetTester tester, String label, String text) async {
    await tester.enterText(field(label), text);
    await tester.pumpAndSettle();
  }

  testWidgets('كل موظف يبدأ من عمله، ولا يرى ما ليس له', (tester) async {
    for (final (job, title, tabs) in [
      ('owner', 'أين شحناتك الآن', ['الرئيسية', 'شحناتي', 'المساعدة']),
      ('order_entry', 'هاتف الزبون', ['شحناتي', 'حسابي']),
      ('viewer', 'مريم حسن', ['شحناتي', 'حسابي']),
      ('accountant', 'هاتفك', <String>[]),
    ]) {
      await tester.pumpWidget(const SizedBox());
      await open(tester, FakeServer({'GET /me': (_) => me(job: job, powers: [])}));
      expect(find.text(title), findsOneWidget, reason: job);
      expect(
        [
          for (final tab in tester.widgetList<AppTabBar>(find.byType(AppTabBar)))
            for (final one in tab.tabs) one.label,
        ],
        tabs,
        reason: job,
      );
    }
  });

  testWidgets('شحنة جديدة: كل خطوة تقول ما ينقصها، والمبلغ الناقص يُصحح بضغطة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: []),
      'POST /shipments': (_) => shipmentFile(),
    });
    await open(tester, server);
    await typeOnPad(tester, '٠٧٧٠٥٥٥٠١٢١');
    expect(find.text('اكتب اسم الزبون'), findsOneWidget);
    await write(tester, 'اسم الزبون', 'مريم حسن');
    await tap(tester, 'اختر من القائمة');
    await tester.enterText(find.byType(TextField).last, 'الحسين');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(find.text('حي الحسين'), findsNWidgets(2));
    await tap(tester, 'كربلاء');
    await write(tester, 'أقرب نقطة دالة', 'قرب جامع الرشيد');
    await tap(tester, 'التالي: المبلغ');
    await typeOnPad(tester, '45');
    await tap(tester, 'تقصد 45,000؟');
    expect(find.textContaining('أجرة'), findsOneWidget, reason: 'التلميح وحده، والأجرة ليست له');
    await tap(tester, 'احفظ بـ45,000، والتالية');
    await passSaved(tester, 'مريم حسن');
    expect(find.text('الكرادة، أدخلت الآن: 1'), findsOneWidget);
    final sent = server.lastTo('POST /shipments');
    expect(sent, containsPair('areaId', 13));
    expect(sent, containsPair('governorate', 'karbala'));
    expect(sent, containsPair('codAmount', 45000));
    expect(sent, containsPair('storeId', 1));
    expect(server.received.map((one) => one.$1), isNot(contains('POST /quote')));
  });

  testWidgets('رسالة ملصوقة تملأ الحقول، ويُسأل عن الناقص فقط', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: ['fee.read']),
      'POST /message-reading': (_) => {
        'name': 'مريم حسن',
        'phone': '07705550121',
        'phone2': null,
        'governorate': 'basra',
        'areaId': 11,
        'landmark': 'قرب جامع الرشيد',
        'codAmount': 45000,
      },
    });
    await open(tester, server);
    await pasteMessage(tester, 'مريم حسن 07705550121 الزبير 45 الف');
    await tap(tester, 'صحيح، التالي');
    expect(find.text('احفظ بـ45,000، والتالية'), findsOneWidget);
    expect(find.text('يصلك 40,000'), findsOneWidget);
    await typeOnPad(tester, '3000');
    expect(find.textContaining('يُسجل عليك 2,000'), findsOneWidget);
    await typeOnPad(tester, '0');
    await tap(tester, 'التالي: قيمة البضاعة');
    await typeOnPad(tester, '30000');
    expect(find.text('احفظ مدفوعة، والتالية'), findsOneWidget);
  });

  group('بطاقة الزبون', () {
    const known = {
      ...{'name': 'مريم حسن', 'phone2': null, 'governorate': 'basra', 'areaId': 11},
      ...{'address': 'قرب جامع الرشيد', 'wasDelivered': true},
    };
    const suggestion = {'governorate': 'basra', 'areaName': 'الزبير', 'wasDelivered': true};
    FakeServer lookups({
      String outcome = 'own',
      List<Json> addresses = const [known],
      Json score = const {
        ...{'received': 5, 'refused': 2, 'unreached': 1, 'grade': 71, 'level': 'fair'},
      },
    }) => FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: []),
      'POST /customer-lookups': (body) => body['phone'] == '07705550121'
          ? {'id': 'a1', 'outcome': outcome, 'suggestion': suggestion, 'score': score}
          : {'id': 'a2', 'outcome': 'none', 'suggestion': null, 'score': _noOrders},
      'POST /customer-lookups/a1/acceptance': (_) => addresses,
    });
    String written(WidgetTester tester, String label) =>
        tester.widget<TextField>(field(label)).controller!.text;

    testWidgets('لا يمتلئ شيء قبل الموافقة، وما كُتب باليد يبقى، ورقم آخر يمسح ما امتلأ', (
      tester,
    ) async {
      final server = lookups();
      await open(tester, server);
      await typeOnPad(tester, '07705550121');
      expect(find.text('البصرة، الزبير'), findsOneWidget);
      expect(find.text('من زبائنك'), findsOneWidget);
      expect(field('اسم الزبون'), findsNothing, reason: 'قراره أولاً، ثم الحقول');
      await tap(tester, 'أكتب عنواناً آخر');
      expect(written(tester, 'أقرب نقطة دالة'), isEmpty);
      await write(tester, 'اسم الزبون', 'أم علي');
      await tap(tester, 'له عنوان عندنا');
      await tap(tester, 'استعمل بياناته');
      expect(find.text('من الزبون'), findsOneWidget, reason: 'اكتملت بياناته');
      await tap(tester, 'غيّر');
      expect(written(tester, 'اسم الزبون'), 'أم علي');
      expect(written(tester, 'أقرب نقطة دالة'), 'قرب جامع الرشيد');
      await write(tester, 'أقرب نقطة دالة', 'قرب جامع الرشيد، الدار الثانية');

      await tester.tap(find.byTooltip('رجوع'));
      await tester.pumpAndSettle();
      await typeOnPad(tester, '07705550122');
      expect(find.textContaining('امتلأت'), findsNothing);
      expect(written(tester, 'اسم الزبون'), 'أم علي');
      expect(written(tester, 'أقرب نقطة دالة'), isEmpty);
      expect(find.text('اختر من القائمة'), findsOneWidget);
    });

    testWidgets('الدرجة قبل الموافقة، وتحت الحقول إذا عاد إليها', (tester) async {
      await open(tester, lookups());
      await typeOnPad(tester, '07705550121');
      for (final text in ['71%', 'زبون متوسط', 'من 8', 'رفض 2', 'أكّد الموعد معه قبل الإرسال']) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
      await tap(tester, 'استعمل بياناته');
      await tap(tester, 'غيّر');
      expect(
        tester.getTopLeft(find.text('71%')).dy,
        greaterThan(tester.getTopLeft(find.text('أقرب نقطة دالة')).dy),
      );
    });

    testWidgets('ما لا يكفي لدرجة أعداد وحدها، وبلا طلبات سطر واحد', (tester) async {
      const level = {'received': 1, 'refused': 4, 'unreached': 0, 'grade': null};
      await open(tester, lookups(score: {...level, 'level': 'one_sided'}));
      await typeOnPad(tester, '07705550121');
      expect(find.text('السجل غير كافٍ للدرجة'), findsOneWidget);
      expect(find.textContaining('%'), findsNothing);
      await tester.tap(find.byTooltip('رجوع'));
      await tester.pumpAndSettle();
      await typeOnPad(tester, '07705550122');
      expect(find.text('لا طلبات سابقة'), findsOneWidget);
    });

    testWidgets('اثنان على رقم واحد: يختار أحدهما، والتبديل يغيّر ما امتلأ', (tester) async {
      await open(
        tester,
        lookups(
          addresses: [
            known,
            {...known, 'name': 'علي حسن', 'address': 'خلف المستشفى'},
          ],
        ),
      );
      await typeOnPad(tester, '07705550121');
      await tap(tester, 'استعمل بياناته');
      expect(field('اسم الزبون'), findsNothing);
      await tap(tester, 'علي حسن');
      await tap(tester, 'غيّر');
      expect(written(tester, 'أقرب نقطة دالة'), 'خلف المستشفى');
      await tap(tester, 'زبون آخر على هذا الرقم');
      await tap(tester, 'مريم حسن');
      await tap(tester, 'غيّر');
      expect(written(tester, 'اسم الزبون'), 'مريم حسن');
      expect(written(tester, 'أقرب نقطة دالة'), 'قرب جامع الرشيد');
    });

    testWidgets('بلا إنترنت: زبونه من ذاكرة التطبيق بلا درجة، ومن لا يعرفه يُكتب باليد', (
      tester,
    ) async {
      final server = lookups();
      server.answers['GET /customers'] = (_) => [
        {...known, 'phone': '07705550121'},
      ];
      server.answers['POST /customer-lookups'] = (_) => throw http.ClientException('no network');
      await open(tester, server);
      await typeOnPad(tester, '07705550121');
      expect(find.text('البصرة، الزبير'), findsOneWidget);
      expect(find.textContaining('%'), findsNothing);
      await tap(tester, 'استعمل بياناته');
      await tap(tester, 'غيّر');
      expect(written(tester, 'أقرب نقطة دالة'), 'قرب جامع الرشيد');
      await tester.tap(find.byTooltip('رجوع'));
      await tester.pumpAndSettle();
      await typeOnPad(tester, '07705550122');
      expect(find.text('من زبائنك'), findsNothing);
      expect(field('اسم الزبون'), findsOneWidget);
    });

    testWidgets('يحذف زبوناً من ملف شحنته، ويزول الزر معه', (tester) async {
      var isKnown = true;
      final server = lookups();
      server.answers['GET /customers'] = (_) => [
        if (isKnown) {...known, 'phone': '07705550121'},
      ];
      server.answers['POST /customer-removals'] = (_) {
        isKnown = false;
        return {'ok': true};
      };
      server.answers['GET /shipments/260000001'] = (_) => shipmentFile();
      await open(tester, server);
      await tap(tester, 'شحناتي');
      await tap(tester, 'مريم حسن');
      await tap(tester, 'الحركات ورقم الشحنة');
      await tap(tester, 'احذف الزبون من زبائنك');
      await tap(tester, 'نعم، احذفه');
      expect(server.lastTo('POST /customer-removals'), {'phone': '07705550121'});
      expect(find.text('احذف الزبون من زبائنك'), findsNothing);
    });

    testWidgets('زبون عند غيره: العنوان وحده، والرجوع خطوة لا يُعد بحثاً ثانياً', (tester) async {
      final server = lookups(
        outcome: 'shared',
        addresses: [
          {...known, 'name': null, 'areaId': null},
        ],
      );
      await open(tester, server);
      await typeOnPad(tester, '07705550121');
      expect(find.text('زبون مسجل عندنا'), findsOneWidget);
      await tap(tester, 'استعمل عنوانه');
      expect(find.text('اكتب اسم الزبون'), findsOneWidget);
      expect(find.text('اختر من القائمة'), findsOneWidget, reason: 'المنطقة أُغلقت');
      await tester.tap(find.byTooltip('رجوع'));
      await tester.pumpAndSettle();
      await tap(tester, 'التالي');
      expect(find.text('امتلأ عنوانه من طلباته السابقة. اكتب اسم الزبون'), findsOneWidget);
      expect(server.received.where((one) => one.$1 == 'POST /customer-lookups'), hasLength(1));
    });
  });

  group('انقطع الإنترنت عند الحفظ', () {
    Object noConnection(Json _) => throw http.ClientException('no connection');
    late Answer send;
    late Map<String, Answer> answers;
    setUp(() {
      send = noConnection;
      answers = {
        'GET /me': (_) => me(job: 'order_entry', powers: []),
        'POST /message-reading': (_) => {
          ...{'name': 'مريم حسن', 'phone': '07705550121', 'phone2': null, 'governorate': 'basra'},
          ...{'areaId': 11, 'landmark': 'قرب جامع الرشيد', 'codAmount': 45000},
        },
        'POST /shipments': (body) => send(body),
      };
    });

    Future<FakeServer> saveOffline(WidgetTester tester) async {
      final server = FakeServer(answers);
      await open(tester, server);
      await pasteMessage(tester, 'رسالة');
      await tap(tester, 'صحيح، التالي');
      await tap(tester, 'احفظ بـ45,000، والتالية');
      expect(find.text('لا إنترنت الآن'), findsOneWidget);
      await passSaved(tester, 'مريم حسن');
      expect(find.text('تنتظر الإنترنت: 1'), findsOneWidget);
      return server;
    }

    Future<void> wait(WidgetTester tester) async {
      await tester.pump(const Duration(seconds: 21));
      await tester.pumpAndSettle();
    }

    testWidgets('تُحفظ في الهاتف، ويُدخل غيرها، وتُرسل وحدها بالرقم نفسه', (tester) async {
      final server = await saveOffline(tester);
      expect(find.text('هاتف الزبون'), findsOneWidget);
      final first = server.lastTo('POST /shipments');
      await wait(tester);
      expect(find.text('تنتظر الإنترنت: 1'), findsOneWidget);
      send = (_) => shipmentFile();
      await wait(tester);
      expect(server.lastTo('POST /shipments'), first);
      expect(find.textContaining('تنتظر الإنترنت'), findsNothing);
    });

    testWidgets('أُغلق التطبيق قبل أن تصل: يرسلها عندما يُفتح', (tester) async {
      await saveOffline(tester);
      await tester.pumpWidget(const SizedBox());
      send = (_) => shipmentFile();
      final server = FakeServer(answers);
      await open(tester, server);
      expect(server.lastTo('POST /shipments')['recipientName'], 'مريم حسن');
      expect(find.textContaining('تنتظر الإنترنت'), findsNothing);
    });

    testWidgets('رفضها السيرفر بعد عودة الإنترنت: يفتحها ويصححها، أو يحذفها', (tester) async {
      final server = await saveOffline(tester);
      final id = server.lastTo('POST /shipments')['requestId'];
      send = (_) => const Refusal(409, 'no_price', 'لا نوصل', {'areaId': 'لا نوصل إليها بعد'});
      await wait(tester);
      expect(find.text('لم تُقبل: لا نوصل إليها بعد'), findsOneWidget);
      await tap(tester, 'مريم حسن');
      await tap(tester, 'صحّحها');
      send = (_) => shipmentFile();
      await tap(tester, 'احفظ بـ45,000، والتالية');
      await passSaved(tester, 'مريم حسن');
      expect(server.lastTo('POST /shipments')['requestId'], id);
      expect(find.textContaining('لم تُقبل'), findsNothing);
      expect(find.text('الكرادة، أدخلت الآن: 1'), findsOneWidget);
    });

    testWidgets('له متجران وفتح التطبيق من جديد: يصحح المرفوضة في متجرها، بلا سؤال عنه', (
      tester,
    ) async {
      answers['GET /me'] = (_) => me();
      final server = FakeServer(answers);
      await open(tester, server);
      await tester.tap(find.bySemanticsLabel('شحنة جديدة'));
      await tester.pumpAndSettle();
      await pasteMessage(tester, 'رسالة');
      await tap(tester, 'صحيح، التالي');
      await tap(tester, 'المنصور');
      await tap(tester, 'احفظ بـ45,000، والتالية');
      await tester.pumpWidget(const SizedBox());
      send = (_) => const Refusal(409, 'no_price', 'لا نوصل', {'areaId': 'لا نوصل إليها بعد'});
      await open(tester, server);
      await tester.tap(find.bySemanticsLabel('شحنة جديدة'));
      await tester.pumpAndSettle();
      await tap(tester, 'مريم حسن');
      await tap(tester, 'صحّحها');
      send = (_) => shipmentFile();
      await tap(tester, 'احفظ بـ45,000، والتالية');
      expect(server.lastTo('POST /shipments')['storeId'], 2);
    });

    testWidgets('عاد الإنترنت والتطبيق قديم: تبقى تنتظر، وتصل بعد التحديث', (tester) async {
      final server = await saveOffline(tester);
      send = (_) => const Refusal(426, 'app_too_old', 'حدّث التطبيق');
      await wait(tester);
      expect(find.textContaining('لم تُقبل'), findsNothing);
      expect(find.textContaining('تنتظر الإنترنت'), findsOneWidget);
      send = (_) => shipmentFile();
      await wait(tester);
      expect(find.textContaining('تنتظر الإنترنت'), findsNothing);
      expect(server.lastTo('POST /shipments')['recipientName'], 'مريم حسن');
    });

    testWidgets('أُوقف قبل أن تصل: تذهب إلى صاحب الحساب، ولا تبقى في هاتفه', (tester) async {
      var isStopped = false;
      const ended = Refusal(401, 'unauthenticated', 'انتهت الجلسة');
      answers['GET /me'] = (_) => isStopped ? ended : me(job: 'order_entry', powers: []);
      answers['POST /late-shipments'] = (_) => {'ok': true};
      final server = await saveOffline(tester);
      isStopped = true;
      send = (_) => ended;
      await wait(tester);
      expect(find.text('كلمة السر'), findsOneWidget);
      final sent = server.lastTo('POST /late-shipments');
      expect(sent['pass'], '1.20000.mark');
      expect(sent['shipment'], server.lastTo('POST /shipments'));
      await wait(tester);
      expect(server.received.where((one) => one.$1 == 'POST /late-shipments'), hasLength(1));
    });

    testWidgets('خرج بنفسه: تبقى حتى يدخل، ولا نسأل عنها كل مرة', (tester) async {
      var isIn = true;
      answers['GET /me'] = (_) => isIn
          ? me(job: 'order_entry', powers: [])
          : const Refusal(401, 'unauthenticated', 'انتهت الجلسة');
      answers['POST /auth/logout'] = (_) {
        isIn = false;
        return {'ok': true};
      };
      answers['POST /late-shipments'] = (_) => const Refusal(409, 'still_working', 'ادخل');
      final server = await saveOffline(tester);
      await tap(tester, 'حسابي');
      expect(find.textContaining('شحنات لم تُرسل بعد: 1'), findsOneWidget);
      await tap(tester, 'خروج');
      await wait(tester);
      await wait(tester);
      expect(server.received.where((one) => one.$1 == 'POST /late-shipments'), hasLength(1));
    });
  });

  testWidgets('كتبها زميله على الهاتف نفسه ولم تُرسل: يعرف من يستعمله الآن', (tester) async {
    const written = {
      ...{'memberId': 7, 'writerName': 'علي حسن', 'pass': '7.20000.mark'},
      'writtenAt': '2026-12-26T09:10:00Z',
      'shipment': {'requestId': 'a', 'recipientName': 'مريم حسن'},
    };
    FlutterSecureStorage.setMockInitialValues({
      'kept_shipments': jsonEncode([written]),
    });
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: []),
      'POST /late-shipments': (_) => const Refusal(409, 'still_working', 'ادخل'),
    });
    await open(tester, server);
    expect(server.lastTo('POST /late-shipments')['pass'], '7.20000.mark');
    expect(find.text('كتبها علي حسن ولم تُرسل: 1'), findsOneWidget);
    expect(find.text('مريم حسن'), findsNothing);
    // أوقفه صاحب الحساب بعد ذلك، وزميله باقٍ في التطبيق
    await tester.pump(const Duration(minutes: 61));
    await tester.pumpAndSettle();
    expect(server.received.where((one) => one.$1 == 'POST /late-shipments').length, greaterThan(1));
  });

  testWidgets('رُفضت ولم يصححها أحد شهراً: لا يبقى زبونها في الهاتف', (tester) async {
    Json refused(String id, int days) => {
      ...{'memberId': 1, 'writerName': 'ليان سعد', 'pass': '1.20000.mark'},
      'writtenAt': DateTime.now().toUtc().subtract(Duration(days: days)).toIso8601String(),
      'shipment': {'requestId': id, 'recipientName': id},
      'problem': 'لا نوصل إليها بعد',
    };
    FlutterSecureStorage.setMockInitialValues({
      'kept_shipments': jsonEncode([refused('قديمة', 31), refused('حديثة', 29)]),
    });
    await open(tester, FakeServer({'GET /me': (_) => me(job: 'order_entry', powers: [])}));
    final saved = await const FlutterSecureStorage().read(key: 'kept_shipments');
    expect(saved, isNot(contains('قديمة')));
    expect(saved, contains('حديثة'));
  });

  testWidgets('شحنة كتبها من أُوقف: يقرر فيها صاحب الحساب من رئيسيته', (tester) async {
    final late = [
      {
        ...{'id': 4, 'memberName': 'كرار عادل', 'writtenAt': '2026-12-26T07:00:00Z'},
        ...{'storeName': 'الكرادة', 'recipientName': 'هدى سالم', 'governorate': 'basra'},
        ...{'recipientPhone': '07705550199', 'areaName': 'الزبير', 'address': 'قرب السوق'},
        ...{'codAmount': 30000, 'pieces': 1},
      },
    ];
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /late-shipments': (_) => late,
      'POST /late-shipments/4/create': (_) {
        late.clear();
        return shipmentFile();
      },
    });
    await open(tester, server);
    expect(find.text('شحنة هدى سالم: 30,000'), findsOneWidget);
    expect(find.textContaining('كتبها كرار عادل بلا إنترنت'), findsOneWidget);
    await tap(tester, 'أنشئها');
    expect(find.text('شحنة هدى سالم: 30,000'), findsNothing);
  });

  testWidgets('قائمة الشحنات: القسم والبحث يصلان السيرفر، والملف يعود إليها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    await tap(tester, 'راجعة');
    expect(server.queries['GET /shipments'], {'view': 'returning'});
    await tester.enterText(find.byType(TextField), 'مريم');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(server.queries['GET /shipments'], {'view': 'returning', 'q': 'مريم'});
    await tap(tester, 'مريم حسن');
    expect(find.text('أرسل الحالة للزبون'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await tap(tester, 'سُلّمت');
    expect(server.queries['GET /shipments'], {'view': 'delivered'});
    expect(tester.widget<TextField>(find.byType(TextField)).controller?.text, '');
  });

  testWidgets('قبل الاستلام: تُعدّل وتُلغى. وبعده لا', (tester) async {
    var file = shipmentFile();
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'PUT /shipments/260000001': (_) => file,
      'POST /shipments/260000001/cancel': (_) => file = shipmentFile(
        over: {'mayEdit': false, 'title': 'ملغاة', 'tone': 'bad', 'customerText': null},
      ),
    });
    await open(tester, server);
    await tap(tester, 'مريم حسن');
    await tap(tester, 'عدّلها');
    await write(tester, 'أقرب نقطة دالة', 'مقابل المدرسة');
    await tap(tester, 'احفظ التعديل');
    expect(server.lastTo('PUT /shipments/260000001')['address'], 'مقابل المدرسة');
    await tap(tester, 'ألغها');
    await tap(tester, 'نعم، ألغها');
    expect(find.text('ملغاة'), findsOneWidget);
    expect(find.text('عدّلها'), findsNothing);
    expect(find.text('أرسل الحالة للزبون'), findsNothing);
  });

  Future<void> openOrder(WidgetTester tester, FakeServer server) async {
    await open(tester, server);
    await tap(tester, 'مريم حسن');
  }

  testWidgets('بعد الاستلام: يغيّر العنوان في مكانه، ويرى من يؤكده، ويتراجع', (tester) async {
    Json file = pickedUp();
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'POST /shipments/260000001/changes': (_) => file = pickedUp(
        changes: [change('address', before: 'قرب جامع الرشيد', after: 'قرب مدرسة الفرات')],
        over: {'address': 'قرب مدرسة الفرات'},
      ),
      'POST /shipments/260000001/changes/7/withdraw': (_) => file = pickedUp(),
    });
    await openOrder(tester, server);
    await tester.tap(find.byTooltip('غيّر العنوان'));
    await tester.pumpAndSettle();
    await write(tester, 'العنوان', 'قرب مدرسة الفرات');
    await tap(tester, 'أكد التغيير');
    expect(server.lastTo('POST /shipments/260000001/changes'), containsPair('kind', 'address'));
    expect(find.text('ينتظر تأكيد الفرع. كان: قرب جامع الرشيد'), findsOneWidget);
    expect(find.byTooltip('غيّر العنوان'), findsNothing);
    await tap(tester, 'ألغِ التغيير');
    expect(find.byTooltip('غيّر العنوان'), findsOneWidget);
  });

  testWidgets('المدفوعة: لا يُحفظ العنوان إلا برمز صاحب الحساب، أو يُحوّل لموظف', (tester) async {
    final file = pickedUp(ways: {'address': 'owner_code'});
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments/260000001': (_) => file,
      'POST /shipments/260000001/change-code': (_) => {'from': 'message', 'tail': '47'},
      'POST /shipments/260000001/changes': (_) => file,
    });
    await openOrder(tester, server);
    await tester.tap(find.byTooltip('غيّر العنوان'));
    await tester.pumpAndSettle();
    AppButton save() => tester.widget<AppButton>(find.widgetWithText(AppButton, 'أكد التغيير'));
    expect(save().onPressed, isNull);
    await tap(tester, 'أؤكده برمز');
    await write(tester, 'الرمز الذي وصل هاتف صاحب الحساب، وآخره 47', '123456');
    expect(save().onPressed, isNotNull);
    await tap(tester, 'بلا رمز، حوّله لموظف');
    final sent = server.lastTo('POST /shipments/260000001/changes');
    expect(sent, containsPair('toStaff', true));
    expect(sent, isNot(contains('code')));
  });

  testWidgets('زيارة أخرى بيوم من التقويم، والإيقاف بعد سؤال', (tester) async {
    final file = pickedUp(ways: {'cancel': 'staff'});
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'POST /shipments/260000001/changes': (_) => file,
    });
    await openOrder(tester, server);
    await tap(tester, 'زيارة أخرى، أو إيقاف الشحنة');
    await tap(tester, 'اطلب زيارة أخرى');
    await tap(tester, '30');
    await tap(tester, 'حسنًا');
    expect(
      server.lastTo('POST /shipments/260000001/changes'),
      allOf(containsPair('kind', 'date'), containsPair('value', '2026-12-30')),
    );
    await tap(tester, 'أوقف الشحنة');
    expect(find.text('سبب cancel'), findsOneWidget);
    await tap(tester, 'نعم، أوقفها');
    expect(server.lastTo('POST /shipments/260000001/changes'), containsPair('kind', 'cancel'));
  });

  for (final (name, brightness, scale) in [
    ('نهاراً بخط 130%', Brightness.light, 1.3),
    ('ليلاً', Brightness.dark, 1.0),
  ]) {
    testWidgets('هاتف ضيق $name: كل شاشة تُقرأ وتُضغط', (tester) async {
      tester.platformDispatcher
        ..platformBrightnessTestValue = brightness
        ..textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearAllTestValues);
      Json file = pickedUp(
        changes: [change('note', after: 'الباب الأسود', text: 'لم يُقبل', tone: 'bad')],
        ways: {'address': 'owner_code'},
      );
      await open(
        tester,
        FakeServer({
          'GET /me': (_) => me(),
          'GET /shipments': (_) => page([
            shipment(over: {'title': 'العنوان ناقص', 'tone': 'waiting', 'need': 'address'}),
            shipment(over: {'title': 'خرجت للتوصيل', 'tone': 'moving', 'courierName': 'حسين علي'}),
          ]),
          'GET /shipments/260000001': (_) => file,
        }),
      );
      tester.view.physicalSize = const Size(360, 1800);
      await tester.pumpAndSettle();
      Future<void> check() async {
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        expect(fontsShown(tester), everyElement(startsWith('packages/')));
      }

      await check();
      await tap(tester, 'شحناتي');
      await check();
      await tap(tester, 'مريم حسن');
      await check();
      await tester.tap(find.byTooltip('غيّر العنوان'));
      await tester.pumpAndSettle();
      await check();
      await tester.tap(find.byTooltip('رجوع').last);
      await tester.pumpAndSettle();
      file = shipmentFile();
      await tap(tester, 'مريم حسن');
      await tap(tester, 'عدّلها');
      await tap(tester, 'تفاصيل أكثر');
      await check();
    });
  }
}
