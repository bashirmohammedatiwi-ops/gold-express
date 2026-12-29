import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/shipments/shipment_form.dart';

import 'fake_server.dart';

const _priced = {
  'id': 8,
  'storeId': 1,
  'name': 'طقم زجاج',
  'description': 'كوبان',
  'pieces': 2,
  'channelId': 11,
  'codAmount': 30000,
  'addsFee': true,
  'fragile': true,
  'parcelSize': 'medium',
};

const _presets = {
  'templates': [
    _priced,
    {..._priced, 'id': 9, 'name': 'السعر شامل', 'addsFee': false},
  ],
  'channels': [
    {'id': 11, 'storeId': 1, 'name': 'الموقع'},
    {'id': 12, 'storeId': 1, 'name': 'المعرض'},
  ],
};

void main() {
  setUp(startEmptyPhone);

  Future<void> tap(WidgetTester tester, String label) async {
    final found = find.text(label).last;
    await tester.ensureVisible(found);
    await tester.tap(found);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(360, 1700)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<FakeServer> details(WidgetTester tester, {required bool seesFee}) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: [if (seesFee) 'fee.read']),
      'GET /presets': (_) => _presets,
      'POST /shipments': (_) => shipmentFile(),
    });
    await open(tester, server);
    await typeOnPad(tester, '07705550121');
    Future<void> write(String label, String text) async {
      await tester.enterText(
        find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField)),
        text,
      );
      await tester.pumpAndSettle();
    }

    await write('اسم الزبون', 'حمزة علي');
    await tap(tester, 'اختر من القائمة');
    await tap(tester, 'الزبير');
    await write('أقرب نقطة دالة', 'مقابل المدرسة');
    await tap(tester, 'التالي: المبلغ');
    await tap(tester, 'تفاصيل');
    expect(server.queries, isNot(contains('GET /presets')));
    await tap(tester, 'النماذج وقناة البيع');
    expect(server.queries['GET /presets'], {'storeId': '1'});
    return server;
  }

  testWidgets('النموذج يضيف أجرة المنطقة مرة واحدة ولا يبدل هوية الزبون', (tester) async {
    final server = await details(tester, seesFee: true);
    await tap(tester, 'طقم زجاج');
    await tap(tester, 'طقم زجاج');
    await tap(tester, 'رجوع إلى المبلغ');
    await tap(tester, 'احفظ بـ35,000، والتالية');
    final sent = server.lastTo('POST /shipments');
    expect(sent, containsPair('codAmount', 35000));
    expect(sent, containsPair('fragile', true));
    expect(sent, containsPair('parcelSize', 'medium'));
    expect(sent, containsPair('channelId', 11));
    expect(sent, containsPair('description', 'كوبان'));
    expect(sent, containsPair('pieces', 2));
    expect(sent, containsPair('recipientName', 'حمزة علي'));
    expect(sent, containsPair('recipientPhone', '07705550121'));
    expect(sent, containsPair('address', 'مقابل المدرسة'));
    await passSaved(tester, 'حمزة علي');
  });

  testWidgets('بلا صلاحية الأجرة يختار الشامل ويعدّل القناة والمناولة', (tester) async {
    final server = await details(tester, seesFee: false);
    expect(find.text('طقم زجاج'), findsNothing);
    await tap(tester, 'السعر شامل');
    await tap(tester, 'المعرض');
    await tap(tester, 'قابل للكسر');
    await tap(tester, 'كبير');
    await tap(tester, 'رجوع إلى المبلغ');
    await tap(tester, 'احفظ بـ30,000، والتالية');
    final sent = server.lastTo('POST /shipments');
    expect(sent, containsPair('codAmount', 30000));
    expect(sent, containsPair('channelId', 12));
    expect(sent, containsPair('fragile', false));
    expect(sent, containsPair('parcelSize', 'large'));
    expect(server.allTo('POST /quote'), isEmpty);
    await passSaved(tester, 'حمزة علي');
  });

  testWidgets('تعديل المناولة لا يعيد إرسال قناة البيع', (tester) async {
    final file = shipmentFile(over: {'fragile': true, 'parcelSize': 'small', 'channelId': 11});
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'PUT /shipments/260000001': (_) => file,
    });
    await open(tester, server);
    await tap(tester, 'مريم حسن');
    await tap(tester, 'عدّلها');
    await tap(tester, 'تفاصيل أكثر');
    await tap(tester, 'قابل للكسر');
    await tap(tester, 'غير محدد');
    await tap(tester, 'احفظ التعديل');
    final sent = server.lastTo('PUT /shipments/260000001');
    expect(sent, containsPair('fragile', false));
    expect(sent, containsPair('parcelSize', null));
    expect(sent, isNot(contains('channelId')));
  });

  test('المدفوعة تطلب قيمة البضاعة وتبقى القناة والمناولة إذا انقطع الاتصال', () {
    const place = OwnArea(id: 11, name: 'الزبير', governorate: Governorate.basra);
    final form = ShipmentForm(storeId: 1, allowOpen: false)..area = place;
    addTearDown(form.dispose);
    form.applyTemplate(OwnOrderTemplate.fromJson({..._priced, 'codAmount': 0, 'addsFee': false}));
    expect(form.codAmount, 0);
    expect(form.amountProblem, 'اكتب قيمة البضاعة');
    form.value.text = '30000';
    final sent = form.toJson(creating: true);
    final restored = ShipmentForm.kept(sent, [place]);
    addTearDown(restored.dispose);
    expect(restored.toJson(creating: true), sent);
    expect(restored.toJson(), isNot(contains('channelId')));
  });

  test('لا يحتفظ المتجر الجديد بالقناة ولا تُستعمل أجرة المنطقة السابقة', () {
    final form = ShipmentForm(storeId: 1, allowOpen: false);
    addTearDown(form.dispose);
    final template = OwnOrderTemplate.fromJson(_priced);
    form.area = const OwnArea(id: 11, name: 'الزبير', governorate: Governorate.basra);
    expect(() => form.applyTemplate(template), throwsStateError);
    form.applyTemplate(template, fee: 5000);
    form.area = const OwnArea(id: 12, name: 'حي الحسين', governorate: Governorate.basra);
    expect(form.codAmount, isNull);
    form.applyTemplate(template, fee: 6000);
    form.storeId = 2;
    expect(form.channelId, isNull);
    expect(form.codAmount, isNull);
    expect(() => form.applyTemplate(template, fee: 5000), throwsStateError);
  });
}
