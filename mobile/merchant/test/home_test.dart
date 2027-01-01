import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/home/home_screen.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, Map<String, Answer> answers) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(FakeServer({'GET /me': (_) => me(), ...answers}).app);
    await tester.pumpAndSettle();
  }

  testWidgets('المندوب الواقف قبل ربط متوقف: بطاقته أولاً، والربط تحته', (tester) async {
    await open(tester, {
      'GET /amounts': (_) => [amountAsk()],
      'GET /keys': (_) => {
        'keys': [
          apiKey(mode: 'live', over: {'pausedAt': '2026-12-26T07:00:00Z'}),
        ],
        ...{'asks': <Json>[], 'guideUrl': '', 'canGoLive': true},
      },
    });
    expect(tester.widget<AppButton>(find.widgetWithText(AppButton, 'وافق')).kind, ButtonKind.gold);
    expect(
      tester.getTopLeft(find.text('وافق')).dy,
      lessThan(tester.getTopLeft(find.textContaining('متجر الموقع')).dy),
    );
  });

  testWidgets('طلبات المبلغ لم تصل: لا نقول إن لا شيء ينتظره', (tester) async {
    var fails = true;
    await open(tester, {
      'GET /amounts': (_) => fails ? const Refusal(503, 'busy', 'السيرفر مشغول') : [amountAsk()],
    });
    expect(find.text('لا شيء ينتظرك الآن'), findsNothing);
    expect(find.text('السيرفر مشغول'), findsOneWidget);
    fails = false;
    await tester.tap(find.text('حاول مرة ثانية'));
    await tester.pumpAndSettle();
    expect(find.text('وافق'), findsOneWidget);
    expect(find.text('السيرفر مشغول'), findsNothing);
  });

  for (final (status, method, said) in [
    ('requested', 'at_branch', 'طلبته، وينتظر موافقة الفرع'),
    ('approved', 'at_branch', 'جاهز في الفرع، فاحضر لتستلمه'),
    ('approved', 'sent', 'وافق الفرع، ونرسله إليك'),
    ('out', 'sent', 'خرج به من يسلّمه إليك'),
  ]) {
    testWidgets('ماله الذي طلبه: أين وصل، من الرئيسية: $status $method', (tester) async {
      await open(tester, {
        'GET /money': (_) => money(
          over: {
            'open': payout(over: {'status': status, 'method': method}),
          },
        ),
      });
      expect(find.text(said), findsOneWidget);
    });
  }

  testWidgets('زر الرجوع في الهاتف: من أي قسم ومن حسابه إلى الرئيسية، ومنها يخرج', (tester) async {
    await open(tester, {});
    for (final section in [find.text('المال'), find.text('المزيد')]) {
      await tester.tap(section);
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsNothing);
      expect(await tester.binding.handlePopRoute(), isTrue);
      await tester.pumpAndSettle();
      expect(find.byType(HomeScreen), findsOneWidget);
    }
    expect(await tester.binding.handlePopRoute(), isFalse);
  });
}
