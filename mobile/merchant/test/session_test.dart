import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

const _signedOut = Refusal(401, 'unauthenticated', 'انتهت الجلسة');

void main() {
  setUp(startEmptyPhone);

  Finder field(String label) =>
      find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField));

  testWidgets('جهاز جديد: كلمة السر، ثم رمز الهاتف، ثم الدخول', (tester) async {
    var isIn = false;
    final server = FakeServer({
      'GET /me': (_) => isIn ? me() : _signedOut,
      'POST /auth/login': (body) {
        isIn = body['code'] == '123456';
        return {'needsCode': !isIn};
      },
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.enterText(field('رقم الموبايل'), '٠٧٧٠٠٠٠٠٠٠١');
    await tester.enterText(field('كلمة السر'), 'my-secret-word');
    await tester.tap(find.text('دخول'));
    await tester.pumpAndSettle();
    expect(find.textContaining('هذا جهاز جديد'), findsOneWidget);
    await tester.enterText(field('الرمز'), '123456');
    await tester.tap(find.text('تأكيد'));
    await tester.pumpAndSettle();
    expect(find.text('تحتاجك'), findsOneWidget);
    expect(server.lastTo('POST /auth/login')['phone'], '07700000001');
  });

  testWidgets('رمز ضاع: يطلب غيره، أو يرجع ويصحح رقمه', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => _signedOut,
      'POST /auth/login': (body) => body['code'] == null
          ? {'needsCode': true}
          : const Refusal(422, 'invalid', 'راجع الحقول', {'code': 'الرمز غير صحيح'}),
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.enterText(field('رقم الموبايل'), '07700000001');
    await tester.enterText(field('كلمة السر'), 'my-secret-word');
    await tester.tap(find.text('دخول'));
    await tester.pumpAndSettle();
    await tester.enterText(field('الرمز'), '111111');
    await tester.tap(find.text('تأكيد'));
    await tester.pumpAndSettle();
    expect(find.text('الرمز غير صحيح'), findsOneWidget);
    await tester.tap(find.text('أرسل رمزاً جديداً'));
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /auth/login').containsKey('code'), false);
    expect(find.text('الرمز غير صحيح'), findsNothing);
    await tester.ensureVisible(find.text('رجوع'));
    await tester.tap(find.text('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('07700000001'), findsOneWidget);
  });

  testWidgets('كلمة سر خاطئة: الرسالة تظهر وما كُتب يبقى', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => _signedOut,
      'POST /auth/login': (_) => const Refusal(401, 'bad_credentials', 'غير صحيحة'),
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.enterText(field('رقم الموبايل'), '07700000001');
    await tester.tap(find.text('دخول'));
    await tester.pumpAndSettle();
    expect(find.text('غير صحيحة'), findsOneWidget);
    expect(find.text('07700000001'), findsOneWidget);
  });

  testWidgets('من ليس له مكان بعد يرى دعوته ويقبلها', (tester) async {
    var isAccepted = false;
    final invite = {
      'memberId': 7,
      'merchantName': 'أزياء ليان',
      'job': 'packing',
      'endsAt': '2026-12-27T10:00:00Z',
    };
    final server = FakeServer({
      'GET /me': (_) => isAccepted
          ? me(job: 'packing', powers: [])
          : {
              'phone': '07700000001',
              'places': <Json>[],
              'invites': [invite],
              'current': null,
            },
      'POST /invites/accept': (_) {
        isAccepted = true;
        return {'ok': true};
      },
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    expect(find.text('دعوة من أزياء ليان'), findsOneWidget);
    await tester.tap(find.text('أقبل وأبدأ'));
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /invites/accept'), {'memberId': 7});
    expect(find.text('شحناتي'), findsOneWidget);
    expect(find.text('فريقي'), findsNothing);
  });

  testWidgets('من أُوقف وهو داخل يعود إلى شاشة الدخول', (tester) async {
    var isStopped = false;
    final server = FakeServer({
      'GET /me': (_) => isStopped ? _signedOut : me(),
      'GET /team': (_) => _signedOut,
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    isStopped = true;
    await tester.tap(find.byTooltip('حسابي'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('فريقي'));
    await tester.pumpAndSettle();
    expect(find.text('أهلاً بك'), findsOneWidget);
  });
}
