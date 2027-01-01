import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

const _signedOut = Refusal(401, 'unauthenticated', 'انتهت الجلسة');
const _setup = {'secret': 'JBSWY3DPEHPK3PXP', 'uri': 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP'};
Json _fromApp(Json _) => {'from': 'app'};

/// الرسائل مغلقة: صاحب الحساب يفتح حسابه في الفرع بكلمة مؤقتة وتطبيق المصادقة، وفريقه بكلمة منه
void main() {
  setUp(startEmptyPhone);

  Finder field(String label) =>
      find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField));

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(412, 1500)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> enter(WidgetTester tester) async {
    await tester.enterText(field('رقم الموبايل'), '07700000001');
    await tester.enterText(field('كلمة السر'), 'given-word');
    await tap(tester, 'دخول');
  }

  Json activation({String? signedAt}) => {
    'now': {
      'linkedAt': '2026-12-26T09:00:00Z',
      'signedAt': signedAt,
      'callTail': '47',
      'branchName': 'فرع النجف',
      'branchPhone': null,
    },
  };

  testWidgets('صاحب الحساب: كلمته، ثم تطبيقه، ثم أول رمز، ثم ما بقي عليه', (tester) async {
    var isIn = false;
    final server = FakeServer({
      'GET /me': (_) => isIn ? me(isHeld: true) : _signedOut,
      'GET /auth': _fromApp,
      'GET /activation': (_) => activation(),
      'POST /auth/login': (body) {
        if (body['password'] == 'given-word' && body['newPassword'] == null) {
          return login(codeFrom: 'app', needsPassword: true, linksApp: true);
        }
        if (body['code'] == null) {
          return login(codeFrom: 'app', needsCode: true, linksApp: true, setup: _setup);
        }
        if (body['code'] != '123456') {
          return const Refusal(422, 'invalid', 'راجع الحقول', {'code': 'الرمز غير صحيح'});
        }
        isIn = true;
        return login(codeFrom: 'app');
      },
    });
    await open(tester, server);
    await enter(tester);
    await tester.enterText(field('كلمة السر الجديدة'), 'my-own-word-2026');
    await tester.enterText(field('اكتبها مرة ثانية'), 'my-own-word');
    await tap(tester, 'احفظ، والتالي');
    expect(find.text('لا تشبه الأولى'), findsOneWidget);
    await tester.enterText(field('اكتبها مرة ثانية'), 'my-own-word-2026');
    await tap(tester, 'احفظ، والتالي');
    expect(find.text('JBSW Y3DP EHPK 3PXP'), findsOneWidget);

    await tap(tester, 'ربطته، والتالي');
    await tester.enterText(find.byType(TextField), '111111');
    await tester.pumpAndSettle();
    expect(find.text('الرمز غير صحيح'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '123456');
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /auth/login')['password'], 'my-own-word-2026');
    expect(find.text('هاتفك مربوط'), findsOneWidget);

    await tap(tester, 'إلى الرئيسية');
    expect(find.text('حسابك ينتظر موافقة الإدارة'), findsOneWidget);
    expect(find.text('وقّع الورقة في فرع النجف'), findsOneWidget);
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    expect(find.text('موظفوك'), findsNothing);
    expect(find.text('قواعد متجرك'), findsNothing);
  });

  testWidgets('وافقت الإدارة: تُفتح رئيسيته كاملة وحدها', (tester) async {
    var isHeld = true;
    final server = FakeServer({
      'GET /me': (_) => me(isHeld: isHeld),
      'GET /auth': _fromApp,
      'GET /activation': (_) {
        isHeld = false;
        return {'now': null};
      },
    });
    await open(tester, server);
    expect(find.text('حسابك ينتظر موافقة الإدارة'), findsNothing);
    expect(find.text('أين طلباتك الآن'), findsOneWidget);
  });

  testWidgets('أول مرة، أو نسي: يعرف ممن يأخذ كلمته، وبلا طلب رسالة', (tester) async {
    final server = FakeServer({'GET /me': (_) => _signedOut, 'GET /auth': _fromApp});
    await open(tester, server);
    await tap(tester, 'أول مرة، أو نسيت كلمة السر');
    expect(find.text('صاحب الحساب'), findsOneWidget);
    expect(find.text('موظف عند تاجر'), findsOneWidget);
    await tap(tester, 'عندي كلمة مؤقتة');
    expect(field('كلمة السر'), findsOneWidget);
  });

  testWidgets('جهاز جديد: الرمز من التطبيق، ومن ضاع هاتفه يحضر إلى فرعه', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => _signedOut,
      'POST /auth/login': (_) => login(codeFrom: 'app', needsCode: true),
    });
    await open(tester, server);
    await enter(tester);
    expect(find.textContaining('افتح تطبيق المصادقة'), findsOneWidget);
    await tap(tester, 'ضاع هاتفي، أو حذفت التطبيق');
    expect(find.text('احضر بهويتك إلى فرعك'), findsOneWidget);
  });

  testWidgets('موظف جديد: كلمته تظهر لصاحب الحساب مرة، ثم يعطيه غيرها إذا نسي', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /auth': _fromApp,
      'GET /team': (_) => team([member()], codeFrom: 'app'),
      'POST /team': (_) => {'id': 8, 'temporaryPassword': 'kh4m-92xp'},
      'POST /team/5/password': (_) => {'temporaryPassword': 'wq7r-31ab'},
    });
    await open(tester, server);
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    await tap(tester, 'موظفوك');
    await tap(tester, 'أضف موظفاً');
    await tester.enterText(find.byType(TextField).first, 'هدى كريم');
    await tester.enterText(find.byType(TextField).last, '07715550173');
    await tester.pump();
    await tap(tester, 'التالي');
    await tap(tester, 'إدخال الطلبات');
    await tap(tester, 'المنصور');
    await tap(tester, 'التالي');
    await tap(tester, 'أضف هدى');
    expect(find.text('kh4m-92xp'), findsOneWidget);

    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tap(tester, 'كرار عادل');
    await tap(tester, 'أعطه كلمة جديدة');
    expect(find.text('wq7r-31ab'), findsOneWidget);
  });

  testWidgets('مستلم جديد: ينتظر موافقتنا، فلا يُطلب مال', (tester) async {
    var waiting = false;
    Json destination() => {
      'method': 'at_branch',
      'receivers': ['علي حسن'],
      'heldUntil': null,
      'waiting': waiting
          ? {
              'method': 'at_branch',
              'receivers': ['كرار عادل'],
            }
          : null,
    };
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /auth': _fromApp,
      'POST /owner-code': _fromApp,
      'GET /money': (_) => money(over: {'destination': destination()}),
      'GET /rules': (_) => {'allowOpen': true, 'allowPartial': true, 'minPercent': null},
      'PUT /payout-destination': (_) {
        waiting = true;
        return destination();
      },
    });
    await open(tester, server);
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    await tap(tester, 'قواعد متجرك');
    await tap(tester, 'من فرع النجف، نقداً، باسم علي حسن');
    await tester.enterText(find.byType(TextField).first, 'كرار عادل');
    await tester.pumpAndSettle();
    await tap(tester, 'احفظ');
    expect(find.textContaining('من تطبيق المصادقة'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '123456');
    await tester.pumpAndSettle();
    expect(find.textContaining('ينتظر موافقتنا: كرار عادل'), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    await tap(tester, 'المال');
    expect(find.textContaining('سجّلت مستلماً جديداً'), findsOneWidget);
    expect(find.text('اطلب المبلغ'), findsNothing);
  });

  testWidgets('مفتاح حقيقي لا يُنشأ، ويقول السبب', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /auth': _fromApp,
      'GET /keys': (_) => {'keys': <Json>[], 'asks': <Json>[], 'guideUrl': '', 'canGoLive': false},
    });
    await open(tester, server);
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    await tap(tester, 'بيانات حسابك');
    expect(find.text('يُنقل إلى رقم آخر في فرعك، ومعك هويتك'), findsOneWidget);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    await tap(tester, 'ربط متجرك');
    await tap(tester, 'مفتاح جديد');
    expect(find.textContaining('مفاتيح تجريبية فقط'), findsOneWidget);
    expect(find.text('حقيقي'), findsNothing);
  });
}
