import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

const _reports = 'POST /courier-app/reports';

Json _report(Json sent, {int? caseId = 7, String? answer}) => {
  ...{'requestId': sent['requestId'], 'kind': sent['kind'], 'at': '2026-12-26T08:00:00.000Z'},
  ...{'number': sent['number'], 'amount': sent['amount'], 'caseId': caseId},
  ...{'hasLocation': sent['lat'] != null, 'answer': answer},
  'answeredByName': answer == null ? null : 'سعد',
};

void main() {
  /// السيرفر يحفظ البلاغ ويعيده في القائمة، كما يفعل الحقيقي
  Future<Phone> openHelp(
    WidgetTester tester, {
    List<Json> stops = const [],
    int? caseId = 7,
  }) async {
    late final Phone phone;
    phone = await openDay(
      tester,
      day(stops),
      answers: {
        _reports: (sent) {
          final report = _report(sent, caseId: caseId);
          phone.day = {
            ...phone.day,
            'reports': [report],
          };
          return report;
        },
      },
    );
    await tester.tap(find.text('المساعدة'));
    await tester.pumpAndSettle();
    return phone;
  }

  testWidgets('الخطر: ضغطة ترسل البلاغ، ثم موقعه، ثم يظهر رد الفرع', (tester) async {
    final phone = await openHelp(tester);
    phone.here = (lat: 32.0, lng: 44.3);
    await press(tester, 'حادث أو خطر عليّ');
    await press(tester, 'أرسل موقعي للفرع الآن');
    expect(find.text('وصل بلاغك إلى الفرع، ومعه موقعك'), findsOneWidget);
    expect(find.text('أرسل موقعي للفرع الآن'), findsNothing);
    final sent = [
      for (final (call, body) in phone.received)
        if (call == _reports) body,
    ];
    // البلاغ لا ينتظر الموقع، والثاني هو نفسه ومعه الموقع
    expect(sent.map((one) => one['lat']), [null, 32.0]);
    expect(sent.map((one) => one['requestId']).toSet(), hasLength(1));

    phone.day = {
      ...phone.day,
      'reports': [_report(sent.last, answer: 'أنا قادم إليك')],
    };
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('وصل بلاغك إلى الفرع، ومعه موقعك'), findsOneWidget);
    await tester.tap(find.text('دربي'));
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(find.text('رد سعد: أنا قادم إليك'), findsOneWidget);
  });

  testWidgets('بلا إنترنت وبلا موقع: يبقى في الهاتف، ويُرسل وحده بعد عودته', (tester) async {
    final phone = await openHelp(tester);
    phone.isOffline = true;
    await press(tester, 'المركبة تعطلت');
    await press(tester, 'أبلغ الفرع بمكاني');
    expect(find.textContaining('محفوظ في هاتفك'), findsOneWidget);
    expect(find.text('لا تنتظره. اتصل بالفرع الآن.'), findsOneWidget);
    phone.isOffline = false;
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(find.text('وصل بلاغك إلى الفرع'), findsOneWidget);
    expect(phone.countTo(_reports), 1);
  });

  testWidgets('وصل البلاغ وانقطع الاتصال قبل قراءة اليوم، فيبقى إلى أن ينجح التحديث بنفس الرقم', (
    tester,
  ) async {
    final phone = await openHelp(tester);
    final usual = phone.answers[_reports]!;
    phone.answers[_reports] = (body) {
      final answer = usual(body);
      phone.isOffline = true;
      return answer;
    };
    await press(tester, 'حادث أو خطر عليّ');
    await press(tester, 'أرسل موقعي للفرع الآن');
    expect(find.textContaining('محفوظ في هاتفك'), findsOneWidget);
    expect(find.text('أرسل موقعي للفرع الآن'), findsNothing);
    final first = phone.lastTo(_reports)['requestId'];
    phone.answers[_reports] = usual;
    phone.isOffline = false;
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(phone.countTo(_reports), 2);
    expect(phone.lastTo(_reports)['requestId'], first);
    expect(find.text('وصل بلاغك إلى الفرع'), findsOneWidget);
    phone.day = day([]);
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(phone.countTo(_reports), 2);
    expect(find.textContaining('محفوظ في هاتفك'), findsNothing);
    expect(find.text('أرسل موقعي للفرع الآن'), findsOneWidget);
  });

  testWidgets('شحنة مفقودة: يختارها من التي معه', (tester) async {
    final phone = await openHelp(
      tester,
      stops: [stop('DX-1', 'زهراء محمد'), stop('DX-2', 'مروة كريم')],
    );
    await press(tester, 'فقدت شحنة');
    await press(tester, 'مروة كريم');
    await press(tester, 'أبلغ عنها');
    expect(phone.lastTo(_reports), containsPair('number', 'DX-2'));
    expect(find.text('فُتحت القضية رقم 7'), findsOneWidget);
    expect(find.text('البلاغ لا يعني أنك تتحمل المبلغ.'), findsOneWidget);
    // ما بلّغ عنه لا يُبلّغ عنه ثانياً
    expect(find.text('مروة كريم'), findsNothing);
    expect(find.text('زهراء محمد'), findsOneWidget);
  });

  testWidgets('نقد مفقود: المبلغ التقريبي مطلوب، والمكان لا', (tester) async {
    final phone = await openHelp(tester);
    await press(tester, 'فقدت نقداً');
    await press(tester, 'افتح القضية');
    expect(find.text('اكتب المبلغ التقريبي'), findsOneWidget);
    expect(phone.countTo(_reports), 0);
    await tester.enterText(find.byType(TextField).first, '50000');
    await press(tester, 'افتح القضية');
    expect(phone.lastTo(_reports), containsPair('amount', 50000));
    expect(phone.lastTo(_reports), isNot(contains('place')));
  });

  testWidgets('رفضه السيرفر: يعرف الآن، ولا يُعاد إرساله', (tester) async {
    final phone = await openHelp(tester);
    phone.answers[_reports] = (_) => const Refusal(422, 'invalid', 'البلاغ ناقص');
    await press(tester, 'المركبة تعطلت');
    await press(tester, 'أبلغ الفرع بمكاني');
    expect(find.text('البلاغ ناقص. اتصل بالفرع الآن.'), findsOneWidget);
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(phone.countTo(_reports), 1);
  });

  testWidgets('يأخذ شحنات زميله بالمسح', (tester) async {
    final phone = await openHelp(tester);
    phone.answers['POST /courier-app/taken-over'] = (body) {
      phone.day = day([stop('DX-9', 'سجاد ماجد')]);
      return {'number': 'DX-9', 'recipientName': 'سجاد ماجد'};
    };
    await press(tester, 'آخذ شحنات زميل');
    phone.label = 'DX-9';
    await press(tester, 'الكاميرا');
    expect(find.text('صارت معك: سجاد ماجد'), findsOneWidget);
    expect(find.text('أخذتها منه'), findsOneWidget);
    expect(phone.countTo('POST /courier-app/with-colleague'), 0);
    await press(tester, 'انتهيت، إلى دربي');
    expect(find.text('سجاد ماجد'), findsOneWidget);
  });

  testWidgets('كتب رقمها ولم يمسحها: يُسأل هل هي أمامه قبل أن تنتقل', (tester) async {
    const taking = 'POST /courier-app/taken-over';
    final phone = await openHelp(tester);
    phone.answers[taking] = (_) => {'number': 'DX-8', 'recipientName': 'حيدر جواد'};
    phone.answers['POST /courier-app/with-colleague'] = (_) => {
      ...{'number': 'DX-8', 'recipientName': 'حيدر جواد'},
      ...{'areaName': 'المركز', 'holderName': 'كرار ناصر'},
    };
    Future<void> write() async {
      await tester.tap(find.byTooltip('الملصق لا يُقرأ؟ اكتب رقمه'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'DX-8');
      await press(tester, 'تم');
      expect(find.text('حيدر جواد، المركز، مع كرار ناصر'), findsOneWidget);
    }

    await press(tester, 'آخذ شحنات زميل');
    await write();
    await press(tester, 'لا');
    expect(phone.countTo(taking), 0);
    await write();
    await press(tester, 'نعم، أمامي');
    expect(phone.countTo(taking), 1);
    expect(find.text('صارت معك: حيدر جواد'), findsOneWidget);
  });
}
