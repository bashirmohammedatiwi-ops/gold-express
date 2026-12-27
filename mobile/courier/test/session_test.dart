import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  Finder field(String label) =>
      find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField));

  Future<void> enter(WidgetTester tester) async {
    await tester.pumpAndSettle();
    await tester.enterText(field('رقم الموبايل'), '07700000006');
    await tester.enterText(field('كلمة السر'), 'dahab-demo');
    await tester.tap(find.text('دخول'));
    await tester.pumpAndSettle();
  }

  testWidgets('كلمة مؤقتة: يختار كلمته، ثم تظهر قائمته', (tester) async {
    var stage = 'change_password';
    final phone = Phone(
      day: day([stop('DX-1', 'زهراء محمد')]),
      answers: {
        'POST /auth/login': (_) => {'ok': true},
        'GET /auth/me': (_) => me(stage: stage),
        'POST /auth/password': (_) {
          stage = 'ready';
          return {'ok': true};
        },
      },
    );
    await tester.pumpWidget(phone.app);
    await enter(tester);
    await tester.enterText(field('الكلمة المؤقتة'), 'temporary1');
    await tester.enterText(field('كلمة السر الجديدة'), 'my-own-word');
    await tester.tap(find.text('احفظ وابدأ'));
    await tester.pumpAndSettle();
    expect(phone.lastTo('POST /auth/password')['newPassword'], 'my-own-word');
    expect(find.text('زهراء محمد'), findsOneWidget);
  });

  const device = {
    'askedAt': '2026-12-27T04:52:00Z',
    'managerName': 'زينب عبد الله',
    'branchName': 'فرع النجف',
    'branchPhone': '07800000001',
  };

  testWidgets('هاتف جديد: ينتظر مديره، ويعرف أنه بلا إنترنت، ثم تُفتح قائمته وحدها', (
    tester,
  ) async {
    var stage = 'device';
    final phone = Phone(
      day: day([stop('DX-1', 'زهراء محمد')]),
      answers: {
        'POST /auth/login': (_) => {'ok': true},
        'GET /auth/me': (_) => me(stage: stage),
        'GET /auth/device': (_) => device,
      },
    );
    await tester.pumpWidget(phone.app);
    await enter(tester);
    expect(find.text('هاتفك الجديد ينتظر موافقة مدير فرعك'), findsOneWidget);
    expect(find.text('زينب عبد الله'), findsOneWidget);
    expect(await phone.store.account(), null);

    phone.isOffline = true;
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.textContaining('بلا إنترنت'), findsOneWidget);

    phone.isOffline = false;
    stage = 'ready';
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(find.text('زهراء محمد'), findsOneWidget);
  });

  testWidgets('لم يُقبل هاتفه: يعرف ماذا يفعل، ويرجع إلى الدخول', (tester) async {
    final phone = Phone(
      answers: {
        'POST /auth/login': (_) => {'ok': true},
        'GET /auth/me': (_) => me(stage: 'device_refused'),
        'GET /auth/device': (_) => device,
        'POST /auth/logout': (_) => {'ok': true},
      },
    );
    await tester.pumpWidget(phone.app);
    await enter(tester);
    expect(find.textContaining('تأخذها من فرع النجف وأنت حاضر'), findsOneWidget);
    expect(find.text('اتصل بالفرع'), findsOneWidget);
    await tester.tap(find.text('رجوع إلى الدخول'));
    await tester.pumpAndSettle();
    expect(find.text('قائمة يومك، زبوناً بعد زبون.'), findsOneWidget);
  });

  testWidgets('حساب من اللوحة لا يصل القائمة', (tester) async {
    final phone = Phone(
      answers: {
        'POST /auth/login': (_) => {'ok': true},
        'GET /auth/me': (_) => me(permissions: const ['money.read']),
      },
    );
    await tester.pumpWidget(phone.app);
    await enter(tester);
    expect(find.text('هذا الحساب ليس لمندوب'), findsOneWidget);
    expect(await phone.store.account(), null);
  });

  testWidgets('انتهت جلسته: يدخل من جديد، وما سجله يصل بعدها', (tester) async {
    var isOver = false;
    const over = Refusal(401, 'unauthenticated', 'انتهت الجلسة');
    final two = day([stop('DX-1', 'زهراء محمد'), stop('DX-2', 'مروة كريم')]);
    final phone = await openDay(
      tester,
      two,
      answers: {
        'GET /courier-app/day': (_) => isOver ? over : two,
        'POST /courier-app/results': (body) => isOver
            ? over
            : [
                for (final one in (body['results'] as List).cast<Json>())
                  {'requestId': one['requestId'], 'outcome': 'saved', 'message': null},
              ],
        'POST /auth/login': (_) {
          isOver = false;
          return {'ok': true};
        },
        'GET /auth/me': (_) => me(),
      },
    );
    await slide(tester, 'استلمت 50,000');
    isOver = true;
    await tester.pump(const Duration(seconds: 11));
    await tester.pumpAndSettle();
    expect(find.text('قائمة يومك، زبوناً بعد زبون.'), findsOneWidget);
    await enter(tester);
    expect(phone.results.last['number'], 'DX-1');
    expect(phone.countTo('POST /courier-app/results'), 2);
  });

  testWidgets('الخروج وعنده ما لم يصل: يعرف أنه يبقى', (tester) async {
    await openDay(
      tester,
      day([stop('DX-1', 'زهراء محمد')]),
      answers: {
        'POST /auth/logout': (_) => {'ok': true},
      },
    );
    await slide(tester, 'استلمت 50,000');
    await tester.tap(find.text('نقدي'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('حسابي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('1 لم تصل السيرفر بعد'), findsOneWidget);
    await press(tester, 'خروج');
    expect(find.text('قائمة يومك، زبوناً بعد زبون.'), findsOneWidget);
  });
}
