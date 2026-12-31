import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

Json _reason(int id, String label, {String? code, int? under, String kind = 'failure'}) => {
  ...{'id': id, 'kind': kind, 'parentId': under, 'code': code, 'label': label},
};

void main() {
  final written = [
    _reason(1, 'لا يرد على الهاتف', code: 'no_answer'),
    _reason(2, 'الهاتف لا يعمل', code: 'phone_off'),
    _reason(3, 'رفض الطلب', code: 'refused'),
    _reason(4, 'أوقفها التاجر', code: 'stopped_by_merchant'),
    _reason(21, 'رن ولم يجب', code: 'no_answer', under: 1),
    _reason(22, 'أغلق الخط', code: 'no_answer', under: 1),
    _reason(31, 'المبلغ غير جاهز', kind: 'postpone'),
  ];
  final answers = {'GET /courier-app/reasons': (Json _) => written};
  const order = {'order': 'DX-1', 'of': 3};
  Json part(int no, {int amount = 50000, Json over = const {}}) => stop(
    'DX-$no',
    'زهراء محمد',
    amount: amount,
    over: {
      'parcel': {...order, 'no': no},
      ...over,
    },
  );

  Future<void> passUndoTime(WidgetTester tester) async {
    await tester.pump(undoTime + const Duration(seconds: 1));
    await tester.pumpAndSettle();
  }

  Future<void> openReasons(WidgetTester tester, String tile) async {
    await press(tester, 'لم تُسلَّم');
    await press(tester, tile);
  }

  testWidgets('أسباب الإدارة وتفصيلها، بلا إنترنت بعد أول قراءة', (tester) async {
    final phone = await openDay(tester, day([stop('DX-1', 'زهراء محمد')]), answers: answers);
    phone.isOffline = true;
    await press(tester, 'لم تُسلَّم');
    // كل أسباب العنوان أخفتها الإدارة
    expect(find.text('العنوان خطأ'), findsNothing);
    await press(tester, 'لا يرد أو غير موجود');
    expect(find.text('رقم خطأ'), findsNothing);
    expect(find.text('رن ولم يجب'), findsNothing);
    await press(tester, 'لا يرد على الهاتف');
    await press(tester, 'رن ولم يجب');
    await press(tester, 'سجّلها، والتالي');
    expect(find.textContaining('لا يرد على الهاتف: رن ولم يجب'), findsWidgets);
    phone.isOffline = false;
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('reasonId', 21));
    expect(phone.results.single, containsPair('reason', 'no_answer'));
  });

  testWidgets('هاتف لم يقرأ الأسباب بعد يسجل بالمعنى وحده', (tester) async {
    final phone = await openDay(tester, day([stop('DX-1', 'زهراء محمد')]));
    await openReasons(tester, 'لا يرد أو غير موجود');
    await press(tester, 'رقم خطأ');
    await press(tester, 'سجّلها، والتالي');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('reason', 'wrong_number'));
    expect(phone.results.single, isNot(contains('reasonId')));
  });

  testWidgets('سبب التأجيل بعد الموعد، ولا يلزم', (tester) async {
    final phone = await openDay(tester, day([stop('DX-1', 'زهراء محمد')]), answers: answers);
    await openReasons(tester, 'يريد موعداً');
    expect(find.text('المبلغ غير جاهز'), findsNothing);
    await press(tester, 'غداً، الأحد');
    await press(tester, 'المبلغ غير جاهز');
    await press(tester, 'سجّلها، والتالي');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('reasonId', 31));
    expect(phone.results.single, containsPair('postponedTo', '2026-12-27'));
    expect(phone.results.single, isNot(contains('reason')));
  });

  testWidgets('رفضها ودفع أجرة التوصيل: تدخل نقده وتصل مرة واحدة', (tester) async {
    final paying = stop('DX-1', 'زهراء محمد', over: {'feeIfRefused': 5000});
    final phone = await openDay(tester, day([paying, stop('DX-2', 'مروة كريم')]), answers: answers);
    await openReasons(tester, 'لا يريدها');
    expect(find.text('هل دفع أجرة التوصيل؟'), findsNothing);
    await press(tester, 'رفض الطلب');
    await press(tester, 'دفعها كاملة: 5,000');
    await press(tester, 'أخذت 5,000، سجّلها');
    expect(find.text('أخذت أجرة التوصيل 5,000، زهراء محمد'), findsOneWidget);
    await tester.tap(find.text('معك نقداً'));
    await tester.pumpAndSettle();
    expect(find.text('5,000'), findsOneWidget);
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('feePaid', 5000));
    expect(phone.results.single, isNot(contains('collected')));
  });

  testWidgets('تقرر راجعها عند الباب: تُحسب مما زاره، لا كأنه لم يبدأ', (tester) async {
    final refused = {
      ...stop('DX-1', 'زهراء محمد'),
      ...{'state': 'returning', 'failureReason': 'refused', 'reasonText': 'رفض الطلب'},
    };
    await openDay(tester, day([refused]));
    expect(find.text('سلّمت 0، ولم تُسلَّم 1'), findsOneWidget);
    expect(find.text('من 1'), findsOneWidget);
  });

  testWidgets('دفع أقل من الأجرة: لا يُسجل ما لا يقبله السيرفر', (tester) async {
    final paying = stop('DX-1', 'زهراء محمد', over: {'feeIfRefused': 5000});
    final phone = await openDay(tester, day([paying]), answers: answers);
    await openReasons(tester, 'لا يريدها');
    await press(tester, 'رفض الطلب');
    await press(tester, 'دفع أقل منها');
    for (final (digits, problem) in const [
      ('6', 'المبلغ من مضاعفات 250'),
      ('000', 'أجرة توصيلها 5,000، وما زاد عنها يعود للزبون'),
    ]) {
      await press(tester, digits);
      expect(find.text(problem), findsOneWidget);
    }
    await tester.tap(find.widgetWithText(AppButton, 'أخذت 6,000، سجّلها'));
    await tester.pumpAndSettle();
    expect(find.text('لماذا لا يريدها؟'), findsOneWidget);
    for (var at = 0; at < 4; at++) {
      await tester.tap(find.bySemanticsLabel('امسح رقماً'));
      await tester.pump();
    }
    await press(tester, '3');
    await press(tester, '000');
    await press(tester, 'أخذت 3,000، سجّلها');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('feePaid', 3000));
  });

  testWidgets('سُلّم طرد من الطلب بلا إنترنت: لا تُطلب أجرته ممن رفض الآخر', (tester) async {
    const fee = {'feeIfRefused': 5000};
    final phone = await openDay(tester, day([part(1), part(2, over: fee)]));
    phone.isOffline = true;
    await slide(tester, 'استلمت 50,000');
    await openReasons(tester, 'لا يريدها');
    await press(tester, 'رفض الطلب');
    expect(find.text('سجّلها، والتالي'), findsOneWidget);
    expect(find.text('هل دفع أجرة التوصيل؟'), findsNothing);
  });

  testWidgets('طلب من طرود: بقيته تُفتح بعده ولو كانت في آخر القائمة', (tester) async {
    await openDay(tester, day([part(1), stop('DX-9', 'مروة كريم'), part(2, amount: 25000)]));
    expect(find.textContaining('معك من طلبه شحنة واحدة غيرها، مبلغها 25,000'), findsOneWidget);
    await openReasons(tester, 'لا يريدها');
    await press(tester, 'رفض الطلب');
    // قد يرفض واحداً ويأخذ الآخر
    await press(tester, 'سجّلها، والتالي');
    expect(find.text('طرد 2 من 3 من طلب واحد'), findsOneWidget);
  });

  testWidgets('طلب من طرود لم يرد صاحبه: نتيجة واحدة لكلها، ولكل طرد رقمه وتراجعه', (tester) async {
    final phone = await openDay(tester, day([part(1), part(2), stop('DX-9', 'مروة كريم')]));
    await openReasons(tester, 'لا يرد أو غير موجود');
    await press(tester, 'لا يرد');
    await press(tester, 'سجّلها كلها، والتالي');
    expect(find.text('مروة كريم'), findsOneWidget);
    expect(find.text('تراجع'), findsNWidgets(2));
    await passUndoTime(tester);
    expect([for (final one in phone.results) one['number']], ['DX-1', 'DX-2']);
    expect({for (final one in phone.results) one['requestId']}, hasLength(2));
  });

  testWidgets('رقمان للزبون: الثاني أمامه قبل أن يسجل أنه لا يرد', (tester) async {
    final two = stop('DX-1', 'زهراء محمد', over: {'phone2': '07705550122'});
    await openDay(tester, day([two]));
    await openReasons(tester, 'لا يرد أو غير موجود');
    expect(find.text('اتصل بالرقم الثاني'), findsOneWidget);
  });
}
