import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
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
        return login(needsCode: !isIn);
      },
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.enterText(field('رقم الموبايل'), '٠٧٧٠٠٠٠٠٠٠١');
    await tester.enterText(field('كلمة السر'), 'my-secret-word');
    await tester.tap(find.text('دخول'));
    await tester.pumpAndSettle();
    expect(find.text('هذا الجهاز جديد على حسابك'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '123456');
    await tester.pumpAndSettle();
    expect(find.text('أين طلباتك الآن'), findsOneWidget);
    expect(server.lastTo('POST /auth/login')['phone'], '07700000001');
  });

  testWidgets('رمز ضاع: يطلب غيره، أو يرجع ويصحح رقمه', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => _signedOut,
      'POST /auth/login': (body) => body['code'] == null
          ? login(needsCode: true)
          : const Refusal(422, 'invalid', 'راجع الحقول', {'code': 'الرمز غير صحيح'}),
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.enterText(field('رقم الموبايل'), '07700000001');
    await tester.enterText(field('كلمة السر'), 'my-secret-word');
    await tester.tap(find.text('دخول'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '111111');
    await tester.pumpAndSettle();
    expect(find.text('الرمز غير صحيح'), findsOneWidget);
    await tester.tap(find.text('أرسل رمزاً جديداً'));
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /auth/login').containsKey('code'), false);
    expect(find.text('الرمز غير صحيح'), findsNothing);
    await tester.tap(find.byTooltip('رجوع'));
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
    expect(find.text('الطلبات'), findsOneWidget);
    expect(find.text('موظفوك'), findsNothing);
  });

  testWidgets('هاتف قصير ولوحة المفاتيح مفتوحة: الرقم وكلمة السر وزر الدخول معاً', (tester) async {
    await tester.runAsync(loadFonts);
    tester.view
      ..physicalSize = const Size(360, 640)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(FakeServer({'GET /me': (_) => _signedOut}).app);
    await tester.pumpAndSettle();
    await tester.tap(field('رقم الموبايل'));
    tester.view.viewInsets = const FakeViewPadding(bottom: 260);
    await tester.pumpAndSettle();
    final enter = tester.getRect(find.widgetWithText(AppButton, 'دخول'));
    expect(enter.bottom, lessThanOrEqualTo(640 - 260));
    expect(tester.getRect(field('رقم الموبايل')).top, greaterThan(0));
    expect(tester.getRect(field('كلمة السر')).bottom, lessThan(enter.top));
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
    await tester.tap(find.text('المزيد'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('موظفوك'));
    await tester.tap(find.text('موظفوك'));
    await tester.pumpAndSettle();
    expect(find.text('طلباتك ومالك في مكان واحد.'), findsOneWidget);
  });
}
