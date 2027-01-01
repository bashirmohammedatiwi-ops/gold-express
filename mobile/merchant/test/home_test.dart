import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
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

  testWidgets('انقطع الإنترنت وأمامه أرقام قديمة: يعرف أنها قديمة، في كل شاشة', (tester) async {
    var isOffline = false;
    Answer whenOnline(Answer answer) =>
        (body) => isOffline ? throw http.ClientException('no network') : answer(body);
    await open(tester, {
      for (final read in ['GET /shipment-counts', 'GET /handover-work', 'GET /money'])
        read: whenOnline(firstReads[read]!),
      'GET /shipments/260000001': whenOnline((_) => shipmentFile()),
    });
    const stale = 'تعذّر التحديث. ما تراه قد يكون قديماً.';
    for (final open in [
      () => tester.tap(find.text('الطلبات').last),
      () => tester.tap(find.text('مريم حسن')),
      () => tester.tap(find.text('المال').last),
      () => tester.tap(find.text('الرئيسية').last),
    ]) {
      isOffline = false;
      await open();
      await tester.pumpAndSettle();
      expect(find.text(stale), findsNothing);
      isOffline = true;
      await tester.pump(const Duration(minutes: 1, seconds: 1));
      await tester.pumpAndSettle();
      expect(find.text(stale), findsOneWidget);
      isOffline = false;
      await tester.tap(find.text('حاول مرة ثانية'));
      await tester.pumpAndSettle();
      expect(find.text(stale), findsNothing);
      if (find.byTooltip('رجوع').evaluate().isNotEmpty) {
        await tester.tap(find.byTooltip('رجوع'));
        await tester.pumpAndSettle();
      }
    }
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
