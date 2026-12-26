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
final _nour = _item('DX-1', 'نور كاظم');
final _omar = _item('DX-2', 'عمر فائز');

Json _count({
  String kind = 'pickup',
  String status = 'counting',
  List<Json> items = const [],
  List<Json> left = const [],
  Json over = const {},
}) => {
  ...{'id': 9, 'kind': kind, 'status': status, 'merchantId': 2, 'merchantName': 'أزياء ليان'},
  ...{'storeId': 3, 'storeName': 'الكرادة', 'branchId': 1, 'branchName': 'فرع النجف'},
  ...{'courierId': courierId, 'courierName': 'حسين كاظم', 'openedByName': 'حسين كاظم'},
  ...{'openedAt': '2026-12-26T09:00:00.000Z', 'endedAt': null, 'confirmedByName': null},
  ...{'byApp': null, 'note': null, 'count': items.length, 'notReceived': 0, 'flawed': 0},
  ...{'items': items, 'left': left, ...over},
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
    expect(find.text('1: نور كاظم'), findsOneWidget);
    await tap(tester, 'اكتفِ بـ1، ويؤكدها التاجر');
    expect(find.text('ننتظر تأكيد التاجر'), findsOneWidget);

    now = _done([_nour]);
    phone.day = _with(errands(taken: 1));
    await tester.pump(const Duration(seconds: 6));
    await tester.pumpAndSettle();
    expect(find.text('أكد نور 1'), findsOneWidget);
    await tap(tester, 'تم');
    expect(find.text('معك 1 من التجار'), findsOneWidget);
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
    expect(find.textContaining('عدّ التاجر غير عددك'), findsOneWidget);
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
    expect(find.text('أكد أبو ليث 1'), findsOneWidget);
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
    await tap(tester, 'الملصق لا يُقرأ؟ اكتب رقمه');
    await tester.enterText(find.byType(EditableText), 'DX-1');
    await tap(tester, 'أضفها');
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
    expect(find.text('يؤكدها التاجر من تطبيقه'), findsOneWidget);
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
    await tester.tap(find.text('إقفال اليوم').last);
    await tester.pumpAndSettle();
    expect(find.text('معك 3 من التجار. سلّمها لموظف المخزن.'), findsOneWidget);
  });
}

Future<void> tap(WidgetTester tester, String label) async {
  await tester.ensureVisible(find.text(label).last);
  await tester.tap(find.text(label).last);
  await tester.pumpAndSettle();
}
