import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> openTeam(WidgetTester tester, FakeServer server) async {
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.tap(find.text('حسابي'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('فريقي'));
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  Future<void> fillPerson(WidgetTester tester) async {
    await tap(tester, 'أضف موظفاً');
    await tester.enterText(find.byType(TextField).at(0), 'هدى كريم');
    await tester.enterText(find.byType(TextField).at(1), '07715550173');
    await tester.pump();
    await tap(tester, 'التالي');
  }

  testWidgets('إضافة موظف إدخال: يُسأل عن المتجر، ولا رمز', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /team': (_) => team([member()]),
      'POST /team': (_) => {'id': 8},
    });
    await openTeam(tester, server);
    await fillPerson(tester);
    await tap(tester, 'إدخال الطلبات');
    await tap(tester, 'المنصور');
    await tap(tester, 'التالي');
    await tap(tester, 'أضف هدى');
    expect(server.lastTo('POST /team'), {
      'fullName': 'هدى كريم',
      'phone': '07715550173',
      'job': 'order_entry',
      'storeIds': [2],
      'onlyOwn': false,
    });
    expect(find.text('الدعوة تنتظر هدى'), findsOneWidget);
  });

  testWidgets('المحاسب: كل المتاجر بلا سؤال، ورمز على هاتف صاحب الحساب', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /team': (_) => team([member()]),
      'POST /team': (body) => switch (body['code']) {
        null => const Refusal(409, 'code_needed', 'يحتاج رمزاً'),
        '111111' => const Refusal(422, 'invalid', 'خطأ', {'code': 'الرمز غير صحيح'}),
        _ => {'id': 8, 'temporaryPassword': null},
      },
    });
    await openTeam(tester, server);
    await fillPerson(tester);
    await tap(tester, 'محاسب');
    await tap(tester, 'أضف هدى');
    await tester.enterText(find.byType(TextField), '111111');
    await tester.pumpAndSettle();
    expect(find.text('الرمز غير صحيح'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '222222');
    await tester.pumpAndSettle();
    expect(find.text('الدعوة تنتظر هدى'), findsOneWidget);
  });

  testWidgets('رقم مرفوض يعيد إلى خطوته ويظهر سببه تحته', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /team': (_) => team([member()]),
      'POST /team': (_) =>
          const Refusal(409, 'phone_clash', 'لا يمكن', {'phone': 'لا يمكن إضافة هذا الرقم'}),
    });
    await openTeam(tester, server);
    await fillPerson(tester);
    await tap(tester, 'مطّلع');
    await tap(tester, 'الكرادة');
    await tap(tester, 'التالي');
    await tap(tester, 'أضف هدى');
    expect(find.text('من هو؟'), findsOneWidget);
    expect(find.text('لا يمكن إضافة هذا الرقم'), findsOneWidget);
  });

  testWidgets('فتح صلاحية لا يغير غيرها، والإيقاف بضغطة', (tester) async {
    var isStopped = false;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /team': (_) => team([member(state: isStopped ? 'stopped' : 'active')]),
      'PUT /team/5': (_) => {'ok': true},
      'POST /team/5/stop': (_) {
        isStopped = true;
        return {'ok': true};
      },
    });
    await openTeam(tester, server);
    await tap(tester, 'كرار عادل');
    await tap(tester, 'صلاحيات أخرى');
    await tap(tester, 'رؤية الأجرة');
    expect(server.lastTo('PUT /team/5'), {
      'fullName': 'كرار عادل',
      'job': 'order_entry',
      'storeIds': [1],
      'onlyOwn': false,
      'powers': ['fee.read'],
      'discountPerShipment': 10000,
      'discountPerDay': 100000,
    });
    await tap(tester, 'أوقف كرار الآن');
    expect(find.text('أعد كرار للعمل'), findsOneWidget);
  });

  testWidgets('تغيير العمل يعرض ما يفتحه وما يغلقه، ولا يُحفظ قبل الموافقة', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /team': (_) => team([member()]),
      'PUT /team/5': (_) => {'ok': true},
    });
    await openTeam(tester, server);
    await tap(tester, 'كرار عادل');
    await tap(tester, 'غيّر العمل');
    await tap(tester, MemberJob.packing.label);
    expect(find.text('${MemberJob.packing.can}.'), findsOneWidget);
    expect(server.allTo('PUT /team/5'), isEmpty);
    await tester.tap(find.widgetWithText(AppButton, 'غيّر العمل'));
    await tester.pumpAndSettle();
    expect(server.lastTo('PUT /team/5'), containsPair('job', 'packing'));
  });

  testWidgets('مدير المتجر لا يرى السجل ولا يفتح من لا يديره', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'store_manager', powers: ['team.manage']),
      'GET /team': (_) => team([member(canManage: false)]),
    });
    await openTeam(tester, server);
    expect(find.byTooltip('من فعل ماذا'), findsNothing);
    await tap(tester, 'كرار عادل');
    expect(find.text('فريقي'), findsOneWidget);
  });

  for (final (name, brightness, scale) in [
    ('نهاراً بخط 130%', Brightness.light, 1.3),
    ('ليلاً', Brightness.dark, 1.0),
  ]) {
    testWidgets('هاتف ضيق $name: كل نص يُقرأ بخطنا وكل زر يُضغط', (tester) async {
      await tester.runAsync(loadFonts);
      tester.view
        ..physicalSize = const Size(360, 2400)
        ..devicePixelRatio = 1;
      tester.platformDispatcher
        ..platformBrightnessTestValue = brightness
        ..textScaleFactorTestValue = scale;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearAllTestValues);
      final server = FakeServer({
        'GET /me': (_) => me(),
        'GET /team': (_) => team([
          member(job: 'store_manager', powers: ['amount.approve']),
        ]),
      });
      await openTeam(tester, server);
      Future<void> check() async {
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        expect(fontsShown(tester), everyElement(startsWith('packages/')));
      }

      await check();
      await tap(tester, 'كرار عادل');
      await tap(tester, 'صلاحيات أخرى');
      await tester.ensureVisible(find.text('أكبر تخفيض يوافق عليه'));
      await tester.pumpAndSettle();
      await check();
    });
  }

  testWidgets('صاحب الحساب ينقله إلى رقم آخر برمزين، والرمز الخطأ يُصحح في مكانه', (tester) async {
    var isMoved = false;
    final server = FakeServer({
      'GET /me': (_) => isMoved ? const Refusal(401, 'unauthenticated', 'انتهت الجلسة') : me(),
      'POST /owner-phone/code': (_) => {'ok': true},
      'PUT /owner-phone': (body) {
        if (body['newCode'] != '222222') {
          return const Refusal(422, 'invalid', 'خطأ', {'newCode': 'الرمز غير صحيح'});
        }
        isMoved = true;
        return {'ok': true};
      },
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.tap(find.text('حسابي'));
    await tester.pumpAndSettle();
    await tap(tester, 'انقل حسابك إلى رقم آخر');
    await tester.enterText(find.byType(TextField), '07715550199');
    await tester.pump();
    await tap(tester, 'أرسل رمزاً إليه');
    Future<void> confirm(String newCode) async {
      await tester.enterText(find.byType(TextField), newCode);
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField).last, '333333');
      await tester.pumpAndSettle();
    }

    await confirm('111111');
    expect(find.text('الرمز غير صحيح'), findsOneWidget);
    await confirm('222222');
    expect(server.lastTo('PUT /owner-phone'), {
      'phone': '07715550199',
      'newCode': '222222',
      'code': '333333',
    });
    expect(find.text('كلمة السر'), findsOneWidget);
  });
}
