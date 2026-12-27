import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

const _place = {
  ...{'merchantName': 'أزياء ليان', 'storeName': 'الكرادة', 'phone': '07821000030'},
  'address': 'شارع الروان',
};
const _pickup = {
  ...{'id': 4, 'merchantId': 2, 'storeId': 3, ..._place, 'when': 'اليوم بعد الظهر'},
  ...{'isLate': false, 'isOnWay': false, 'count': 2, 'note': null},
};

Json _item(String number, String name) => {
  ...{'number': number, 'recipientName': name, 'areaName': 'العشار', 'codAmount': 45000},
  ...{'flaw': null, 'note': null},
};

/// شحنة نور خارج العدد
Json _aside(String kind, {int? value, String? seal, String? answer}) => {
  ...{'number': 'DX-1', 'recipientName': 'نور كاظم', 'areaName': 'العشار', 'kind': kind},
  ...{'value': value, 'seal': seal, 'answer': answer},
  'needsPhoto': kind == 'value' && seal == null,
};
final _nour = _item('DX-1', 'نور كاظم');
final _omar = _item('DX-2', 'عمر فائز');

Json _count({
  String kind = 'pickup',
  String status = 'counting',
  List<Json> items = const [],
  List<Json> left = const [],
  List<Json> aside = const [],
  Json over = const {},
}) => {
  ...{'id': 9, 'kind': kind, 'status': status, 'merchantId': 2, 'merchantName': 'أزياء ليان'},
  ...{'storeId': 3, 'storeName': 'الكرادة', 'branchId': 1, 'branchName': 'فرع النجف'},
  ...{'courierId': courierId, 'courierName': 'حسين كاظم', 'openedByName': 'حسين كاظم'},
  ...{'openedAt': '2026-12-26T09:00:00.000Z', 'endedAt': null, 'confirmedByName': null},
  ...{'byApp': null, 'note': null, 'count': items.length, 'notReceived': 0, 'flawed': 0},
  ...{'items': items, 'left': left, 'aside': aside, ...over},
};
Json _open(String kind, String status, int count) => {
  ...{'id': 9, 'kind': kind, 'status': status, ..._place, 'count': count},
};
Json _with(Json errands) => day([], over: {'errands': errands});
Json _done(List<Json> items, {Json over = const {}}) => _count(
  status: 'done',
  items: items,
  over: {'endedAt': '2026-12-26T09:20:00.000Z', 'confirmedByName': 'نور', 'byApp': true, ...over},
);

void main() {
  Future<Phone> openMerchants(
    WidgetTester tester,
    Json errands, {
    Map<String, Answer> answers = const {},
  }) async {
    final phone = await openDay(tester, _with(errands), answers: answers);
    await tap(tester, 'التجار');
    return phone;
  }

  testWidgets('من الطلب إلى تأكيد التاجر: ما لم يُمسح يبقى عنده', (tester) async {
    var now = _count(left: [_nour, _omar]);
    late final Phone phone;
    phone = await openMerchants(
      tester,
      errands(pickups: [_pickup]),
      answers: {
        'POST /handovers': (_) {
          phone.day = _with(errands(counts: [_open('pickup', 'counting', 0)]));
          return {'id': 9};
        },
        'GET /handovers/9': (_) => now,
        'POST /handovers/9/items': (_) => now = _count(items: [_nour], left: [_omar]),
        'POST /handovers/9/send': (_) => now = _count(status: 'confirming', items: [_nour]),
      },
    );
    await tap(tester, 'أزياء ليان، الكرادة');
    await tap(tester, 'وصلت، ابدأ المسح');
    expect(phone.lastTo('POST /handovers'), {'merchantId': 2, 'storeId': 3});
    expect(find.text('من 2 مسحتها'), findsOneWidget);

    phone.label = 'DX-1';
    await tap(tester, 'الكاميرا');
    expect(find.text('نور كاظم، العشار، 45,000'), findsOneWidget);
    await tap(tester, 'اكتفِ بـ1، ويؤكدها التاجر');
    expect(find.text('ننتظر تأكيد التاجر'), findsOneWidget);

    now = _done([_nour]);
    phone.day = _with(errands(taken: 1));
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(find.text('1 صارت بعهدتك'), findsOneWidget);
    expect(find.textContaining('أكدها نور'), findsOneWidget);
    await tap(tester, 'رجوع إلى دربي');
    await tap(tester, 'التجار');
    expect(find.textContaining('معك 1 من التجار'), findsOneWidget);
  });

  testWidgets('التاجر عدّ غير عدده، ثم يؤكد بلا تطبيق باسمه', (tester) async {
    var now = _count(items: [_nour, _omar], over: {'note': 'عدّ التاجر 1'});
    final phone = await openMerchants(
      tester,
      errands(counts: [_open('pickup', 'counting', 2)]),
      answers: {
        'GET /handovers/9': (_) => now,
        'POST /handovers/9/items/remove': (_) => now = _count(items: [_nour], left: [_omar]),
        'POST /handovers/9/send': (_) => now = _count(status: 'confirming', items: [_nour]),
        'POST /handovers/9/without-app': (_) =>
            now = _done([_nour], over: {'confirmedByName': 'أبو ليث', 'byApp': false}),
      },
    );
    await tap(tester, 'أزياء ليان، الكرادة');
    expect(find.textContaining('راجعا العدد معاً'), findsOneWidget);
    await tap(tester, 'ما مسحته (2)');
    await tester.ensureVisible(find.text('أخرجها').last);
    await tester.tap(find.text('أخرجها').last);
    await tester.pumpAndSettle();
    expect(phone.lastTo('POST /handovers/9/items/remove'), {'code': 'DX-2'});
    await tap(tester, 'اكتفِ بـ1، ويؤكدها التاجر');
    await tap(tester, 'التاجر لا يستعمل التطبيق');
    await tester.enterText(find.byType(EditableText), 'أبو ليث');
    await tester.pumpAndSettle();
    await tap(tester, 'عدّ معي ووافق');
    expect(phone.lastTo('POST /handovers/9/without-app'), {'receiverName': 'أبو ليث'});
    expect(find.textContaining('أكدها أبو ليث'), findsOneWidget);
  });

  testWidgets('قيمة عالية: لا تدخل العدد قبل صورة وختم وموافقة المدير', (tester) async {
    var now = _count(left: [_nour, _omar]);
    Json value({String? seal, String? answer}) =>
        _aside('value', value: 1350000, seal: seal, answer: answer);
    final phone = await openMerchants(
      tester,
      errands(counts: [_open('pickup', 'counting', 0)]),
      answers: {
        'GET /handovers/9': (_) => now,
        'POST /handovers/9/items': (_) => now = _count(left: [_omar], aside: [value()]),
        'POST /handovers/9/value': (body) => now = _count(
          left: [_omar],
          aside: [value(seal: body['seal'] as String)],
        ),
      },
    );
    await tap(tester, 'أزياء ليان، الكرادة');
    phone.label = 'DX-1';
    await tap(tester, 'الكاميرا');
    expect(find.text('قيمتها 1,350,000'), findsOneWidget);

    await tap(tester, 'صوّرها');
    await tap(tester, 'أرسلها للمدير');
    expect(phone.countTo('POST /handovers/9/value'), 0);
    await tester.enterText(find.byType(EditableText), '٠٠٤٨١٢');
    await tester.pumpAndSettle();
    await tap(tester, 'أرسلها للمدير');
    final sent = phone.lastTo('POST /handovers/9/value');
    expect((sent['number'], sent['seal']), ('DX-1', '004812'));
    expect(phone.lastTo('PUT /courier-app/photos/${sent['photoId']}')['number'], 'DX-1');
    expect(find.textContaining('ننتظر موافقة المدير'), findsOneWidget);
    expect(find.text('من 2 مسحتها'), findsOneWidget);

    now = _count(
      left: [_omar],
      aside: [value(seal: '004812', answer: 'refused')],
    );
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(find.text('لم يوافق المدير. اتركها عند التاجر'), findsOneWidget);
    expect(find.text('من 1 مسحتها'), findsOneWidget);
  });

  testWidgets('تغليف ضعيف: يصوّره، والتاجر بلا تطبيق يوافق باسمه', (tester) async {
    var now = _count(left: [_nour]);
    final phone = await openMerchants(
      tester,
      errands(counts: [_open('pickup', 'counting', 0)]),
      answers: {
        'GET /handovers/9': (_) => now,
        'POST /handovers/9/items': (_) => now = _count(items: [_nour]),
        'POST /handovers/9/packing': (_) => now = _count(aside: [_aside('packing')]),
        'POST /handovers/9/packing/agreed': (_) => now = _count(items: [_nour]),
      },
    );
    await tap(tester, 'أزياء ليان، الكرادة');
    expect(find.text('تغليف ضعيف؟'), findsNothing);
    phone.label = 'DX-1';
    await tap(tester, 'الكاميرا');
    await tap(tester, 'تغليف ضعيف؟');
    final photo = phone.lastTo('POST /handovers/9/packing')['photoId'];
    expect(phone.countTo('PUT /courier-app/photos/$photo'), 1);
    expect(find.text('نور كاظم، خارج العدد حتى يجيب التاجر'), findsOneWidget);
    expect(find.textContaining('ويؤكدها التاجر'), findsNothing);

    await tap(tester, 'التاجر لا يستعمل التطبيق');
    await tester.enterText(find.byType(EditableText), 'أبو ليث');
    await tester.pumpAndSettle();
    await tap(tester, 'وافق أن تُرسل كما هي');
    expect(phone.lastTo('POST /handovers/9/packing/agreed'), {
      ...{'number': 'DX-1', 'receiverName': 'أبو ليث'},
    });
    expect(find.text('استلمت 1، ويؤكدها التاجر'), findsOneWidget);
  });

  testWidgets('يعيد التاجر تغليفها، أو يتركها المندوب عنده', (tester) async {
    var now = _count(
      items: [_omar],
      aside: [_aside('packing', answer: 'repacks')],
    );
    final phone = await openMerchants(
      tester,
      errands(counts: [_open('pickup', 'counting', 1)]),
      answers: {
        'GET /handovers/9': (_) => now,
        'POST /handovers/9/leave': (_) => now = _count(items: [_omar], left: [_nour]),
      },
    );
    await tap(tester, 'أزياء ليان، الكرادة');
    await tap(tester, 'نور كاظم');
    expect(find.textContaining('التاجر يعيد تغليفها'), findsOneWidget);
    expect(find.text('التاجر لا يستعمل التطبيق'), findsNothing);
    await tap(tester, 'اتركها عند التاجر');
    expect(phone.lastTo('POST /handovers/9/leave'), {'number': 'DX-1'});
    expect(find.text('اكتفِ بـ1، ويؤكدها التاجر'), findsOneWidget);
  });

  testWidgets('لم يجد أحداً: يختار السبب ويعود الطلب إلى الفرع', (tester) async {
    late final Phone phone;
    phone = await openMerchants(
      tester,
      errands(pickups: [_pickup]),
      answers: {
        'POST /pickups/4/miss': (_) {
          phone.day = _with(errands());
          return <String, Object?>{};
        },
      },
    );
    await tap(tester, 'أزياء ليان، الكرادة');
    await tap(tester, 'لم أستلم');
    await tap(tester, 'المكان مغلق');
    expect(phone.countTo('POST /pickups/4/miss'), 0);
    await tap(tester, 'أعد الطلب إلى الفرع');
    expect(phone.lastTo('POST /pickups/4/miss'), {'reason': 'closed'});
    expect(find.text('لا طلب استلام لك الآن'), findsOneWidget);
  });

  testWidgets('تاجر لم يطلب، وملصقه لا يُقرأ: يكتب رقمه، وما يُرفض يظهر سببه', (tester) async {
    var refused = true;
    final phone = await openMerchants(
      tester,
      errands(),
      answers: {
        'POST /handovers/by-label': (_) =>
            refused ? const Refusal(409, 'other_branch', 'شحنة فرع بابل') : {'id': 9},
        'GET /handovers/9': (_) => _count(items: [_nour]),
      },
    );
    await tap(tester, 'استلم من تاجر لم يطلب');
    phone.label = 'DX-7';
    await tap(tester, 'الكاميرا');
    expect(find.text('شحنة فرع بابل'), findsOneWidget);
    refused = false;
    await tester.tap(find.byTooltip('الملصق لا يُقرأ؟ اكتب رقمه'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(EditableText), 'DX-1');
    await tap(tester, 'تم');
    expect(phone.lastTo('POST /handovers/by-label'), {'code': 'DX-1'});
    expect(find.text('استلمت 1، ويؤكدها التاجر'), findsOneWidget);
  });

  testWidgets('الراجع: لا يؤكده هو، ويعرف متى خرج من عهدته', (tester) async {
    var now = _count(kind: 'return', status: 'confirming', items: [_nour, _omar]);
    await openMerchants(
      tester,
      errands(counts: [_open('return', 'confirming', 2)]),
      answers: {'GET /handovers/9': (_) => now},
    );
    expect(find.text('2 راجعة معك'), findsOneWidget);
    await tap(tester, 'أزياء ليان، الكرادة');
    expect(find.textContaining('يفتح تطبيقه ويؤكد'), findsOneWidget);
    expect(find.text('التاجر لا يستعمل التطبيق'), findsNothing);
    now = _count(
      kind: 'return',
      status: 'done',
      items: [_nour, _omar],
      over: {
        ...{'endedAt': '2026-12-26T09:20:00.000Z', 'confirmedByName': 'نور', 'notReceived': 1},
      },
    );
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(find.text('استلمها نور'), findsOneWidget);
    expect(find.textContaining('لم يستلم 1 منها'), findsOneWidget);
  });

  testWidgets('لا يُقفل يومه ومعه شحنات تجار', (tester) async {
    await openDay(tester, _with(errands(taken: 3)));
    await openClosingScreen(tester);
    expect(find.text('معك 3 من التجار. سلّمها لموظف المخزن.'), findsOneWidget);
  });
}

Future<void> tap(WidgetTester tester, String label) async {
  await tester.ensureVisible(find.text(label).last);
  await tester.tap(find.text(label).last);
  await tester.pumpAndSettle();
}
