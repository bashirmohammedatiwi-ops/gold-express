import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

const _signedOut = Refusal(401, 'unauthenticated', 'انتهت الجلسة');
Json _byPassword(Json _) => {'from': 'password'};

/// الرموز مطفأة: كلمة السر وحدها، وجهاز صاحب الحساب الجديد يوافق عليه من جهازه الأول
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
    await tester.enterText(field('كلمة السر'), 'my-own-word-2026');
    await tap(tester, 'دخول');
  }

  testWidgets('جهاز جديد: ينتظر، ثم يدخل وحده حين يوافق صاحبه', (tester) async {
    var isApproved = false;
    final server = FakeServer({
      'GET /me': (_) => isApproved ? me() : _signedOut,
      'GET /auth': _byPassword,
      'GET /new-devices': (_) => <Json>[],
      'POST /auth/login': (_) => login(codeFrom: 'password', needsApproval: !isApproved),
    });
    await open(tester, server);
    await enter(tester);
    expect(find.text('وافق من جهازك الأول'), findsOneWidget);
    expect(find.textContaining('رمز'), findsNothing);
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('وافق من جهازك الأول'), findsOneWidget);

    isApproved = true;
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('أين طلباتك الآن'), findsOneWidget);
    expect(server.allTo('POST /auth/login').last['password'], 'my-own-word-2026');
  });

  testWidgets('رُفض الجهاز: يقول السبب ولا يسأل بعده، ومن ضاع جهازه يحضر', (tester) async {
    var isRefused = false;
    final server = FakeServer({
      'GET /me': (_) => _signedOut,
      'GET /auth': _byPassword,
      'POST /auth/login': (_) => isRefused
          ? const Refusal(403, 'device_refused', 'رُفض هذا الجهاز من جهازك الأول')
          : login(codeFrom: 'password', needsApproval: true),
    });
    await open(tester, server);
    await enter(tester);
    isRefused = true;
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('رُفض هذا الجهاز من جهازك الأول'), findsOneWidget);
    final asked = server.allTo('POST /auth/login').length;
    await tester.pump(const Duration(seconds: 20));
    await tester.pumpAndSettle();
    expect(server.allTo('POST /auth/login').length, asked);

    await tap(tester, 'ضاع جهازي الأول');
    expect(find.text('احضر بهويتك إلى فرعك'), findsOneWidget);
    expect(find.text('تدخل من هاتفك الجديد بكلمة مؤقتة'), findsOneWidget);
  });

  testWidgets('على الجهاز الأول: «نعم، أنا» تُدخل الجديد، و«لا» تمنعه وتطلب كلمة أخرى', (
    tester,
  ) async {
    final waiting = [
      for (final id in ['a', 'b'])
        {
          'id': '00000000-0000-4000-8000-00000000000$id',
          'name': 'Chrome على Windows',
          'askedAt': '2026-12-26T09:00:00Z',
        },
    ];
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /auth': _byPassword,
      'GET /new-devices': (_) => waiting,
      for (final device in [...waiting])
        'POST /new-devices/${device['id']}/decision': (_) {
          waiting.remove(device);
          return {'ok': true};
        },
      'POST /own-password': (_) => {'ok': true},
    });
    await open(tester, server);
    expect(find.text('جهاز جديد يريد الدخول إلى حسابك. هل هذا أنت؟'), findsNWidgets(2));
    await tester.tap(find.text('نعم، أنا').first);
    await tester.pumpAndSettle();
    expect(find.text('نعم، أنا'), findsOneWidget);
    await tap(tester, 'لا، امنعه');
    expect(server.received.map((one) => one.$2['approve']).whereType<bool>(), [true, false]);

    expect(find.text('كلمة سر جديدة'), findsOneWidget);
    await tester.enterText(field('كلمة السر الحالية'), 'my-own-word-2026');
    await tester.enterText(field('كلمة السر الجديدة'), 'another-word-2027');
    await tester.enterText(field('اكتبها مرة ثانية'), 'another-word');
    await tap(tester, 'غيّرها');
    expect(find.text('لا تشبه الأولى'), findsOneWidget);
    await tester.enterText(field('اكتبها مرة ثانية'), 'another-word-2027');
    await tap(tester, 'غيّرها');
    expect(server.lastTo('POST /own-password'), {
      'currentPassword': 'my-own-word-2026',
      'newPassword': 'another-word-2027',
    });
    await tester.pumpAndSettle(const Duration(seconds: 5));
  });

  testWidgets('من يستلم ماله: يؤكده بكلمة سره', (tester) async {
    Json destination() => {
      'method': 'at_branch',
      'receivers': ['علي حسن'],
      'heldUntil': null,
      'waiting': null,
    };
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /auth': _byPassword,
      'GET /new-devices': (_) => <Json>[],
      'POST /owner-code': _byPassword,
      'GET /money': (_) => money(over: {'destination': destination()}),
      'GET /rules': (_) => {'allowOpen': true, 'allowPartial': true, 'minPercent': null},
      'PUT /payout-destination': (_) => destination(),
    });
    await open(tester, server);
    await tap(tester, 'المزيد');
    await tap(tester, 'قواعد متجرك');
    await tap(tester, 'من فرع النجف، نقداً، باسم علي حسن');
    expect(find.textContaining('حتى نتصل بك'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'كرار عادل');
    await tester.pumpAndSettle();
    await tap(tester, 'احفظ');
    expect(find.textContaining('رمز'), findsNothing);
    await tester.enterText(field('كلمة السر'), 'my-own-word-2026');
    await tap(tester, 'أكد');
    expect(server.lastTo('PUT /payout-destination')['code'], 'my-own-word-2026');
  });
}
