import 'dart:async';
import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:merchant/session/gate.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';
import 'writing.dart';

const _noOrders = {
  ...{'received': 0, 'refused': 0, 'unreached': 0, 'grade': null, 'level': 'none'},
};

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  testWidgets('كل موظف يبدأ من عمله، ولا يرى ما ليس له', (tester) async {
    for (final (job, title, tabs) in [
      ('owner', 'أين طلباتك الآن', ['الرئيسية', 'الطلبات', 'للمندوب', 'المال']),
      ('order_entry', 'هاتف الزبون', ['الطلبات', 'المزيد']),
      ('viewer', 'مريم حسن', ['الطلبات', 'المزيد']),
      ('accountant', 'بيانات حسابك', <String>[]),
    ]) {
      await tester.pumpWidget(const SizedBox());
      await open(
        tester,
        FakeServer({
          'GET /me': (_) => me(job: job, powers: [if (job == 'owner') 'money.use']),
        }),
      );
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

  testWidgets('رابط قسم ليس من عمله يرجعه إلى أوله، لا إلى رفض', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'packing', powers: ['shipments.read', 'shipments.handover']),
    });
    await open(tester, server);
    for (final path in ['/money', '/new', '/home']) {
      GoRouter.of(tester.element(find.byType(AppTabBar))).go(path);
      await tester.pumpAndSettle();
      expect(find.text('ليست لديك صلاحية'), findsNothing, reason: path);
      expect(tester.widget<AppTabBar>(find.byType(AppTabBar)).tabs.length, 3, reason: path);
      expect(server.received.where((one) => one.$1 == 'GET /money'), isEmpty, reason: path);
    }
  });

  testWidgets('طلب جديد: ما ينقصه يظهر تحت خاناته، والمبلغ الناقص يُصحح بضغطة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: []),
      'POST /shipments': (_) => shipmentFile(),
    });
    await open(tester, server);
    expect(find.textContaining('بقيت'), findsNothing, reason: 'لا نلومه قبل أن يحفظ');
    await press(tester, 'احفظ الطلب');
    expect(find.text('بقيت 5 خانات'), findsOneWidget);
    expect(find.text('اكتب اسم الزبون'), findsOneWidget);
    expect(server.allTo('POST /shipments'), isEmpty);
    await writeIn(tester, 'هاتف الزبون', '٠٧٧٠٥٥٥٠١٢١');
    await writeIn(tester, 'اسم الزبون', 'مريم حسن');
    expect(find.text('بقيت 3 خانات'), findsOneWidget);
    await press(tester, 'اختر المنطقة');
    await tester.enterText(find.byType(TextField).last, 'الحسين');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(find.text('حي الحسين'), findsNWidgets(2));
    await press(tester, 'كربلاء');
    await writeIn(tester, 'أقرب نقطة دالة', 'قرب جامع الرشيد');
    await writeIn(tester, payment, '45');
    expect(find.text('اكتب المبلغ كاملاً'), findsOneWidget);
    await press(tester, 'تقصد 45,000؟');
    expect(find.textContaining('أجرة'), findsOneWidget, reason: 'التلميح وحده، والأجرة ليست له');
    await press(tester, 'احفظ الطلب');
    expect(find.text('حُفظ طلب مريم حسن'), findsOneWidget);
    expect(find.text('الطلب عندك الآن، ولم يُرسل بعد'), findsOneWidget);
    expect(find.text('اطبع الملصق'), findsOneWidget);
    final sent = server.lastTo('POST /shipments');
    expect(sent, containsPair('areaId', 13));
    expect(sent, containsPair('governorate', 'karbala'));
    expect(sent, containsPair('codAmount', 45000));
    expect(sent, containsPair('storeId', 1));
    expect(server.received.map((one) => one.$1), isNot(contains('POST /quote')));
    await press(tester, 'طلب آخر');
    expect(writtenIn(tester, 'هاتف الزبون'), isEmpty);
  });

  testWidgets('رسالة ملصوقة تملأ الخانات، والصافي يتبع ما يكتبه', (tester) async {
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
      'POST /shipments': (_) => shipmentFile(over: {'codAmount': 0}),
    });
    await open(tester, server);
    await pasteMessage(tester, 'مريم حسن 07705550121 الزبير 45 الف');
    expect(find.text('امتلأ الطلب من الرسالة. راجعه قبل الحفظ.'), findsOneWidget);
    expect(find.text('الصافي لك'), findsOneWidget);
    expect(find.text('40,000'), findsOneWidget);
    await writeIn(tester, payment, '3000');
    expect(find.textContaining('يُسجل عليك 2,000'), findsOneWidget);
    await press(tester, 'الزبون دفع لي مسبقاً');
    expect(find.text('الزبون دفع لك مسبقاً، فلا نأخذ منه شيئاً'), findsOneWidget);
    await press(tester, 'احفظ الطلب');
    expect(find.text('اكتب قيمة البضاعة'), findsOneWidget);
    await writeIn(tester, 'قيمة البضاعة', '30000');
    await press(tester, 'احفظ الطلب');
    expect(server.lastTo('POST /shipments'), containsPair('codAmount', 0));
    expect(server.lastTo('POST /shipments'), containsPair('declaredValue', 30000));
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
    Future<void> phone(WidgetTester tester, String number) =>
        writeIn(tester, 'هاتف الزبون', number);

    testWidgets('لا يمتلئ شيء قبل موافقته، وما كُتب باليد يبقى، ورقم آخر يمسح ما امتلأ', (
      tester,
    ) async {
      await open(tester, lookups());
      await writeIn(tester, 'اسم الزبون', 'أم علي');
      await phone(tester, '07705550121');
      expect(find.text('البصرة، الزبير'), findsOneWidget);
      expect(find.text('من زبائنك'), findsOneWidget);
      expect(writtenIn(tester, 'أقرب نقطة دالة'), isEmpty);
      await press(tester, 'استعمل اسمه وعنوانه');
      expect(find.text('امتلأت بياناته. راجعها.'), findsOneWidget);
      expect(writtenIn(tester, 'اسم الزبون'), 'أم علي');
      expect(writtenIn(tester, 'أقرب نقطة دالة'), 'قرب جامع الرشيد');
      expect(find.text('اختر المنطقة'), findsNothing);
      await writeIn(tester, 'أقرب نقطة دالة', 'قرب جامع الرشيد، الدار الثانية');

      await phone(tester, '07705550122');
      expect(find.textContaining('امتلأت'), findsNothing);
      expect(writtenIn(tester, 'اسم الزبون'), 'أم علي');
      expect(writtenIn(tester, 'أقرب نقطة دالة'), isEmpty);
      expect(find.text('اختر المنطقة'), findsOneWidget);
    });

    testWidgets('درجة الزبون مع أعدادها قبل أن يقرر', (tester) async {
      await open(tester, lookups());
      await phone(tester, '07705550121');
      for (final text in ['71%', 'استلم 5 من 8', 'رفض 2', 'أكّد الموعد معه قبل الإرسال']) {
        expect(find.text(text), findsOneWidget, reason: text);
      }
    });

    testWidgets('ما لا يكفي لدرجة أعداد وحدها، وبلا طلبات سطر واحد', (tester) async {
      const level = {'received': 1, 'refused': 4, 'unreached': 0, 'grade': null};
      await open(tester, lookups(score: {...level, 'level': 'one_sided'}));
      await phone(tester, '07705550121');
      expect(find.text('استلم 1 من 5'), findsOneWidget);
      expect(find.textContaining('%'), findsNothing);
      await phone(tester, '07705550122');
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
      await phone(tester, '07705550121');
      await press(tester, 'استعمل اسمه وعنوانه');
      expect(writtenIn(tester, 'اسم الزبون'), isEmpty);
      expect(find.textContaining('على هذا الرقم اثنان'), findsOneWidget);
      await press(tester, 'علي حسن');
      expect(writtenIn(tester, 'أقرب نقطة دالة'), 'خلف المستشفى');
      await press(tester, 'اختر زبوناً غيره على هذا الرقم');
      await press(tester, 'مريم حسن');
      expect(writtenIn(tester, 'اسم الزبون'), 'مريم حسن');
      expect(writtenIn(tester, 'أقرب نقطة دالة'), 'قرب جامع الرشيد');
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
      await phone(tester, '07705550121');
      expect(find.text('البصرة، الزبير'), findsOneWidget);
      expect(find.textContaining('%'), findsNothing);
      await press(tester, 'استعمل اسمه وعنوانه');
      expect(writtenIn(tester, 'أقرب نقطة دالة'), 'قرب جامع الرشيد');
      await phone(tester, '07705550122');
      expect(find.text('من زبائنك'), findsNothing);
      expect(find.textContaining('زبون جديد'), findsNothing, reason: 'لا نعرف بلا إنترنت');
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
      await press(tester, 'الطلبات');
      await press(tester, 'مريم حسن');
      await press(tester, 'ما حدث للطلب');
      await press(tester, 'احذف الزبون من زبائنك');
      await press(tester, 'نعم، احذفه');
      expect(server.lastTo('POST /customer-removals'), {'phone': '07705550121'});
      expect(find.text('احذف الزبون من زبائنك'), findsNothing);
    });

    testWidgets('زبون عند غيره: العنوان وحده بلا اسمه، والمنطقة المغلقة تُختار من جديد', (
      tester,
    ) async {
      final server = lookups(
        outcome: 'shared',
        addresses: [
          {...known, 'name': null, 'areaId': null},
        ],
      );
      await open(tester, server);
      await phone(tester, '07705550121');
      expect(find.text('زبون مسجل عندنا'), findsOneWidget);
      await press(tester, 'استعمل عنوانه');
      expect(writtenIn(tester, 'اسم الزبون'), isEmpty);
      expect(writtenIn(tester, 'أقرب نقطة دالة'), 'قرب جامع الرشيد');
      expect(find.text('اختر المنطقة'), findsOneWidget, reason: 'المنطقة أُغلقت');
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
      await press(tester, 'احفظ الطلب');
      expect(find.text('لا إنترنت الآن'), findsOneWidget);
      expect(find.textContaining('في هاتفك الآن'), findsOneWidget);
      expect(find.text('اطبع الملصق'), findsNothing, reason: 'لا رقم له بعد');
      await press(tester, 'طلب آخر');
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

    testWidgets('ما بقي في الهاتف يُقال حيث يبحث عن طلباته، ويفتحه من هناك', (tester) async {
      answers['GET /me'] = (_) => me();
      final server = FakeServer(answers);
      await open(tester, server);
      await tester.tap(find.bySemanticsLabel('طلب جديد'));
      await tester.pumpAndSettle();
      await pasteMessage(tester, 'رسالة');
      await press(tester, 'الكرادة');
      await press(tester, 'احفظ الطلب');
      await press(tester, 'لاحقاً');
      expect(find.text('أين طلباتك الآن'), findsOneWidget);
      expect(find.text('في هاتفك ولم تُرسل بعد: 1'), findsOneWidget);
      await press(tester, 'الطلبات');
      expect(find.text('في هاتفك ولم تُرسل بعد: 1'), findsOneWidget);
      await press(tester, 'للمندوب');
      expect(find.text('في هاتفك ولم تُرسل بعد: 1'), findsOneWidget);
      send = (_) => const Refusal(409, 'no_price', 'لا نوصل', {'areaId': 'لا نوصل إليها بعد'});
      await wait(tester);
      await press(tester, 'لم تُقبل: 1');
      expect(find.text('لم تُقبل: لا نوصل إليها بعد'), findsOneWidget);
    });

    testWidgets('فتح التطبيق بلا إنترنت: يعرف أن ما كتبه محفوظ', (tester) async {
      await saveOffline(tester);
      await tester.pumpWidget(const SizedBox());
      answers['GET /me'] = noConnection;
      await open(tester, FakeServer(answers));
      expect(find.text('تنتظر الإنترنت: 1'), findsOneWidget);
      // نسخة سابقة لم تحفظ حسابه، فلا يُفتح له شيء حتى يجيب السيرفر
      await tester.pumpWidget(const SizedBox());
      await const FlutterSecureStorage().delete(key: 'kept_account');
      await open(tester, FakeServer(answers));
      expect(find.textContaining('طلبات لم تُرسل بعد: 1'), findsOneWidget);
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
      await press(tester, 'مريم حسن');
      await press(tester, 'صحّحها');
      send = (_) => shipmentFile();
      await press(tester, 'احفظ الطلب');
      expect(find.text('حُفظ طلب مريم حسن'), findsOneWidget);
      expect(server.lastTo('POST /shipments')['requestId'], id);
      await press(tester, 'طلب آخر');
      expect(find.textContaining('لم تُقبل'), findsNothing);
    });

    testWidgets('يصحح المرفوضة وفي النموذج طلب آخر: يُسأل أولاً، ثم يعرف ماذا يصحح', (
      tester,
    ) async {
      await saveOffline(tester);
      send = (_) => const Refusal(409, 'no_price', 'لا نوصل', {'areaId': 'لا نوصل إليها بعد'});
      await wait(tester);
      await writeIn(tester, 'اسم الزبون', 'نور كاظم');
      Future<void> fix() async {
        await press(tester, 'مريم حسن');
        await press(tester, 'صحّحها');
      }

      await fix();
      await press(tester, 'أكمل ما أكتبه');
      expect(writtenIn(tester, 'اسم الزبون'), 'نور كاظم');
      await fix();
      await press(tester, 'امسحه وصحّح طلب مريم حسن');
      expect(writtenIn(tester, 'اسم الزبون'), 'مريم حسن');
      expect(find.text('تصحّح طلب مريم حسن. لم يُقبل: لا نوصل إليها بعد'), findsOneWidget);
      await tester.tap(find.byTooltip('اتركه الآن'));
      await tester.pumpAndSettle();
      expect(writtenIn(tester, 'اسم الزبون'), isEmpty);
      expect(find.text('لم تُقبل: لا نوصل إليها بعد'), findsOneWidget, reason: 'يبقى ينتظره');
    });

    testWidgets('له متجران وفتح التطبيق من جديد: يصحح المرفوضة في متجرها، بلا سؤال عنه', (
      tester,
    ) async {
      answers['GET /me'] = (_) => me();
      final server = FakeServer(answers);
      await open(tester, server);
      await tester.tap(find.bySemanticsLabel('طلب جديد'));
      await tester.pumpAndSettle();
      await pasteMessage(tester, 'رسالة');
      await press(tester, 'المنصور');
      await press(tester, 'احفظ الطلب');
      await tester.pumpWidget(const SizedBox());
      send = (_) => const Refusal(409, 'no_price', 'لا نوصل', {'areaId': 'لا نوصل إليها بعد'});
      await open(tester, server);
      await tester.tap(find.bySemanticsLabel('طلب جديد'));
      await tester.pumpAndSettle();
      await press(tester, 'مريم حسن');
      await press(tester, 'صحّحها');
      send = (_) => shipmentFile();
      await press(tester, 'احفظ الطلب');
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

    testWidgets('انتهت جلسته وهو يكتب: يبقى ما كتبه، ويُرسل حين يدخل', (tester) async {
      var isIn = true;
      const ended = Refusal(401, 'unauthenticated', 'انتهت الجلسة');
      answers['GET /me'] = (_) => isIn ? me(job: 'order_entry', powers: []) : ended;
      answers['POST /late-shipments'] = (_) => const Refusal(409, 'still_working', 'ادخل');
      answers['POST /auth/login'] = (_) {
        isIn = true;
        return login();
      };
      send = (_) {
        isIn = false;
        return ended;
      };
      final server = FakeServer(answers);
      await open(tester, server);
      await pasteMessage(tester, 'رسالة');
      await press(tester, 'احفظ الطلب');
      expect(find.text('كلمة السر'), findsOneWidget);
      expect(find.textContaining('طلبات لم تُرسل بعد: 1'), findsOneWidget);
      final written = server.lastTo('POST /shipments');
      var received = 0;
      send = (_) {
        received++;
        return shipmentFile();
      };
      await press(tester, 'دخول');
      expect(received, 1);
      expect(server.allTo('POST /shipments'), everyElement(written));
      expect(find.textContaining('لم تُرسل بعد'), findsNothing);
    });

    testWidgets('انتقل إلى عمل آخر والحفظ جارٍ: الطلب باسم من كتبه', (tester) async {
      final reply = Completer<void>();
      var member = 1;
      answers['GET /me'] = (_) {
        final Json now = me(job: 'order_entry', powers: []);
        return {
          ...now,
          'current': {...now['current'] as Json, 'memberId': member, 'writerPass': 'pass-$member'},
        };
      };
      final server = FakeServer(answers)..hold['POST /shipments'] = reply.future;
      await open(tester, server);
      await pasteMessage(tester, 'رسالة');
      await tester.tap(find.text('احفظ الطلب'));
      await tester.pump();
      member = 2;
      ProviderScope.containerOf(tester.element(find.byType(Gate))).invalidate(meProvider);
      await tester.pump(const Duration(milliseconds: 50));
      await tester.pump(const Duration(milliseconds: 50));
      reply.complete();
      await tester.pumpAndSettle();
      final saved = await const FlutterSecureStorage().read(key: 'kept_shipments');
      expect(saved, contains('"memberId":1'));
      expect(saved, contains('pass-1'));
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
      await press(tester, 'المزيد');
      await press(tester, 'بيانات حسابك');
      expect(find.textContaining('طلبات لم تُرسل بعد: 1'), findsOneWidget);
      await press(tester, 'خروج');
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

  testWidgets('طلب كتبه من أُوقف: يقرر فيه صاحب الحساب من رئيسيته', (tester) async {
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
    expect(find.text('هدى سالم: 30,000'), findsOneWidget);
    expect(find.textContaining('كتبه كرار عادل بلا إنترنت'), findsOneWidget);
    await press(tester, 'أضفه');
    expect(find.text('هدى سالم: 30,000'), findsNothing);
  });
}
