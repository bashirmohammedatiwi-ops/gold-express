/// سيرفر في الذاكرة لاختبار الشاشات، ومعه ما وصله
library;

import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/main.dart';
import 'package:merchant/uploads/upload_data.dart';

/// هاتف لم يُحفظ فيه شيء
void startEmptyPhone() => FlutterSecureStorage.setMockInitialValues({});

typedef Answer = Object? Function(Json body);

class Refusal {
  const Refusal(this.status, this.code, this.message, [this.fields = const {}]);
  final int status;
  final String code;
  final String message;
  final Map<String, String> fields;
}

class FakeServer {
  FakeServer(this.answers);

  /// «POST /team» وما يرجع لها. ما لم يُذكر فيها خطأ في الاختبار
  final Map<String, Answer> answers;
  final List<(String, Json)> received = [];

  /// ما بعد «?» في آخر قراءة لكل مسار
  final Map<String, Map<String, String>> queries = {};

  /// ما تلتقطه الكاميرا بالترتيب
  final List<TakenPhoto> camera = [];

  /// ما تقرؤه الكاميرا الآن
  String label = '';

  /// ما يختاره من ملفات هاتفه بالترتيب
  final List<ChosenFile> files = [];

  Json lastTo(String call) => allTo(call).last;
  List<Json> allTo(String call) => [
    for (final (sent, body) in received)
      if (sent == call) body,
  ];

  Future<http.Response> _answer(http.Request request) async {
    final path = request.url.path.replaceFirst('/api/merchant-app', '');
    final call = '${request.method} $path';
    final body = switch (request) {
      http.Request(bodyBytes: []) => <String, dynamic>{},
      http.Request(headers: {'content-type': 'application/json'}) =>
        jsonDecode(request.body) as Json,
      _ => {'bytes': request.bodyBytes},
    };
    received.add((call, body));
    queries[call] = request.url.queryParameters;
    final reply = answers[call] ?? firstReads[call];
    // خادم سابق لا يعرف اقتراحات البلاغ الاختيارية. الرد الصريح يسبق هذا البديل.
    if (reply == null && RegExp(r'^GET /shipments/[^/]+/help$').hasMatch(call)) {
      return http.Response('{"code":"not_found","message":"Not found"}', 404);
    }
    if (reply == null) fail('no answer for $call');
    final answer = reply(body);
    if (answer is Uint8List) return http.Response.bytes(answer, 200);
    final (status, content) = answer is Refusal
        ? (answer.status, {'code': answer.code, 'message': answer.message, 'fields': answer.fields})
        : (200, answer);
    return http.Response.bytes(utf8.encode(jsonEncode(content)), status);
  }

  Widget get app => ProviderScope(
    overrides: [
      apiProvider.overrideWith(
        (ref) => Api(
          address: 'https://server.test',
          client: MockClient(_answer),
          say: inOrderWords,
          onSignedOut: ref.read(signedOutProvider.notifier).again,
        ),
      ),
      chooseFileProvider.overrideWithValue(() async => files.removeAt(0)),
      takePhotoProvider.overrideWithValue((_) async => camera.removeAt(0)),
      cameraProvider.overrideWithValue(
        (onCode) => TextButton(onPressed: () => onCode(label), child: const Text('أمام الكاميرا')),
      ),
    ],
    child: const MerchantApp(),
  );
}

const _ownerPowers = [
  'fee.read',
  'amount.approve',
  'claims.open',
  'exports.download',
  'money.use',
  'team.manage',
];
const stores = [
  {'id': 1, 'name': 'الكرادة'},
  {'id': 2, 'name': 'المنصور'},
];

Json me({
  String job = 'owner',
  List<String> powers = _ownerPowers,
  List<Json> invites = const [],
  bool isHeld = false,
}) {
  final place = {'memberId': 1, 'merchantName': 'أزياء ليان', 'job': job};
  return {
    'phone': '07700000001',
    'places': [place],
    'invites': invites,
    'current': {
      ...place,
      'fullName': 'ليان سعد',
      'merchantId': 9,
      'isMerchantActive': true,
      'isHeld': isHeld,
      'powers': powers,
      'allStores': job == 'owner',
      'stores': job == 'owner' ? stores : [stores.first],
      'onlyOwn': false,
      'governorates': <String>[],
      'discountPerShipment': 0,
      'discountPerDay': 0,
      'allowOpen': false,
      'isPartner': false,
      'writerPass': '1.20000.mark',
      'canText': 'التتبع',
      'cannotText': 'رؤية الأجرة',
    },
  };
}

const areas = [
  {'id': 11, 'name': 'الزبير', 'governorate': 'basra'},
  {'id': 12, 'name': 'حي الحسين', 'governorate': 'basra'},
  {'id': 13, 'name': 'حي الحسين', 'governorate': 'karbala'},
];

Json money({Json over = const {}}) => {
  'available': 2150000,
  'waiting': 620000,
  'held': 0,
  'reserved': 0,
  'owes': 0,
  'due': 2770000,
  'expected': 0,
  'branchName': 'فرع النجف',
  'minimum': 50000,
  'replyBy': '2026-12-28T09:00:00Z',
  'open': null,
  'destination': {
    'method': 'at_branch',
    'receivers': <String>[],
    'heldUntil': null,
    'waiting': null,
  },
  'early': null,
  'payeeName': null,
  ...over,
};

Json payout({int id = 2042, String status = 'requested', Json over = const {}}) => {
  'id': id,
  'status': status,
  'method': 'at_branch',
  'amount': 2150000,
  'lineCount': 43,
  'cash': 2365000,
  'fee': 215000,
  'at': '2026-12-26T07:00:00Z',
  'replyBy': null,
  'paidAt': null,
  'askedByName': 'رنا سالم',
  'receiverName': null,
  'reason': null,
  'ownerBy': null,
  'mayCancel': true,
  'mayConfirm': false,
  ...over,
};

Json help({List<Json> decisions = const []}) => {
  'branchName': 'فرع النجف',
  'branchPhone': '07810000001',
  'opensAt': 9,
  'closesAt': 21,
  'decisions': decisions,
};

Json compensation({String state = 'answer', Json over = const {}}) => {
  'id': 7,
  'state': state,
  'reason': 'lost_return',
  'basis': 'declared',
  'amount': 180000,
  'paidAmount': null,
  'number': '260000001',
  'recipientName': 'مريم حسن',
  'why': 'كانت سليمة عند الاستلام، والتلف حدث عندنا.',
  'decidedAt': '2026-12-26T07:00:00Z',
  'answerBy': '2027-01-02T07:00:00Z',
  'objectBy': '2027-01-25T07:00:00Z',
  'waitsForName': null,
  'answers': ['accept', 'object'],
  ...over,
};

Json ticket({String status = 'open', Json over = const {}}) => {
  'id': 31,
  'title': 'أين شحنتي',
  'status': status,
  'number': '260000001',
  'recipientName': 'مريم حسن',
  'payoutId': null,
  'openedAt': '2026-12-26T07:00:00Z',
  'byName': 'سيف رائد',
  'replyBy': status == 'open' ? '2026-12-26T08:00:00Z' : null,
  'isLate': false,
  'isReplied': status != 'open',
  'rating': null,
  'lines': [
    {
      ...{'id': 1, 'at': '2026-12-26T07:00:00Z', 'kind': 'opened', 'byName': 'سيف رائد'},
      'note': 'ضاعت أو تأخرت',
    },
  ],
  'photos': <Json>[],
  'steps': ['answer'],
  ...over,
};

Json photo(int id) => {'id': id, 'takenAt': null, 'sentAt': '2026-12-26T07:00:00Z'};

/// أصغر صورة صحيحة
final pixel = base64Decode(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
);

Json shipment({String number = '260000001', Json over = const {}}) => {
  'number': number,
  'reference': null,
  'recipientName': 'مريم حسن',
  'recipientPhone': '07705550121',
  'governorate': 'basra',
  'areaName': 'الزبير',
  'storeName': 'الكرادة',
  'codAmount': 45000,
  'title': 'جاهزة للاستلام',
  'tone': 'plain',
  'need': null,
  'place': 'yours',
  'placeText': 'عندك',
  'next': null,
  'isHeldBack': false,
  'fragile': false,
  'isPrinted': false,
  'parcel': null,
  'stage': 'yours',
  'postponedTo': null,
  'courierName': null,
  'createdAt': '2026-12-26T07:00:00Z',
  'statusChangedAt': '2026-12-26T07:00:00Z',
  ...over,
};

Json shipmentFile({String number = '260000001', Json over = const {}}) => {
  ...shipment(number: number),
  'storeId': 1,
  'areaId': 11,
  'address': 'قرب جامع الرشيد',
  'recipientPhone2': null,
  'declaredValue': null,
  'pieces': 1,
  'description': null,
  'goods': <Json>[],
  'notes': null,
  'allowOpen': false,
  'fee': 5000,
  'net': 40000,
  'steps': [
    {'at': '2026-12-26T07:00:00Z', 'title': 'أُنشئت', 'by': 'ليان سعد'},
  ],
  'customerText': 'طلبك من أزياء ليان جاهز',
  'mayEdit': true,
  'mayReport': false,
  'mayPrint': true,
  'photos': <Json>[],
  'mayPhoto': false,
  'changes': <Json>[],
  'siblings': <Json>[],
  'options': <Json>[],
  'dates': {'from': '2026-12-27', 'until': '2027-01-02'},
  'amount': amount(),
  ...over,
};

/// استلمناها، فكل تغيير طلب
Json pickedUp({
  List<Json> changes = const [],
  Map<String, String> ways = const {},
  Json over = const {},
}) => shipmentFile(
  over: {
    ...{
      'mayEdit': false,
      'mayReport': true,
      'mayPrint': false,
      'title': 'في المخزن',
      ...{'place': 'company', 'placeText': 'عند الشركة'},
      'stage': 'stored',
      'changes': changes,
    },
    'options': [
      for (final kind in ['date', 'address', 'phone', 'phone2', 'note', 'cancel'])
        {
          'kind': kind,
          'way': ways[kind] ?? 'now',
          'why': (ways[kind] ?? 'now') == 'now' ? null : 'سبب $kind',
        },
    ],
    ...over,
  },
);
Json change(
  String kind, {
  String? before,
  String? after,
  String text = 'ينتظر تأكيد الفرع',
  String tone = 'waiting',
}) => {
  'id': 7,
  'kind': kind,
  'before': before,
  'after': after,
  'text': text,
  'tone': tone,
  'mayWithdraw': tone == 'waiting',
};

Json amount({bool mayAsk = false, String? text, String tone = 'plain', Json? ask}) => {
  'mayAsk': mayAsk,
  'text': text,
  'tone': tone,
  'ask': ask,
};

/// مندوب عند زبون، وينتظر الموافقة على مبلغ أقل
Json amountAsk({Json over = const {}}) => {
  'id': 3,
  'number': '260000001',
  'recipientName': 'مريم حسن',
  'description': 'قميص أزرق',
  'before': 45000,
  'after': 40000,
  'kind': 'amount',
  'back': null,
  'net': 35000,
  'text': 'المندوب حسين عند الزبون الآن، السعر المتفق أقل',
  'askedAt': '2026-12-26T07:00:00Z',
  'dueAt': null,
  'overLimit': null,
  'ownerName': 'ليان سعد',
  ...over,
};

Json page(List<Json> items) => {'items': items, 'nextCursor': null};

/// ما تقرؤه الشاشات الأولى وحدها
const _times = [
  {'day': '2026-12-27', 'part': 'morning', 'label': 'غداً صباحاً'},
  {'day': '2026-12-27', 'part': 'afternoon', 'label': 'غداً بعد الظهر'},
];

/// ما جُهز في متجر، وطلب المندوب له إن وُجد
Json place({int storeId = 1, String name = 'الكرادة', int ready = 12, Json? pickup}) => {
  'storeId': storeId,
  'storeName': name,
  'ready': ready,
  ...{'unprinted': 0, 'heldBack': 0},
  'times': _times,
  'pickup': pickup,
};
Json pickup({Json over = const {}}) => {
  'id': 6,
  'when': 'غداً صباحاً',
  'courierName': null,
  'isOnWay': false,
  'isLate': false,
  'missed': null,
  'mayChange': true,
  ...over,
};
Json handoverRow({String kind = 'pickup', String status = 'confirming', Json over = const {}}) => {
  'id': kind == 'pickup' ? 8 : 9,
  'kind': kind,
  'status': status,
  'storeName': 'الكرادة',
  'courierName': 'علي حميد',
  'count': 2,
  'at': '2026-12-26T10:40:00Z',
  'confirmedByName': null,
  'byApp': null,
  'objectBy': null,
  ...over,
};
Json parcel(String number, String name, {String? reference, int pieces = 1}) => {
  ...{'number': number, 'recipientName': name, 'areaName': 'الزبير', 'pieces': pieces},
  'codes': [number, ?reference],
};
Json handoverItem(String number, String name, {String? flaw}) => {
  ...parcel(number, name),
  'codAmount': 45000,
  'flaw': flaw,
  'note': null,
};
Json packingCheck(int id, String name, {int? photoId}) => {
  ...{'id': id, 'number': 'DX-$id', 'recipientName': name, 'storeName': 'الكرادة'},
  ...{'courierName': 'علي حميد', 'photoId': photoId},
};
Json handoverWork({
  List<Json> places = const [],
  List<Json> confirms = const [],
  List<Json> packing = const [],
  List<Json> toCheck = const [],
}) => {
  ...{'places': places, 'confirms': confirms, 'packing': packing},
  ...{'toCheck': toCheck, 'returning': 0},
};

final Map<String, Answer> firstReads = {
  'GET /notices/unread': (_) => {'unread': 0},
  'GET /auth': (_) => {'from': 'message'},
  'POST /owner-code': (_) => {'from': 'message'},
  'GET /shipments': (_) => page([shipment()]),
  'GET /shipment-counts': (_) => {
    ...{'needs': 1, 'running': 4, 'returning': 2, 'deliveredToday': 3},
    ...{'yours': 2, 'company': 1, 'courier': 1, 'heldBack': 0, 'unprinted': 1},
  },
  'GET /areas': (_) => areas,
  'GET /amounts': (_) => <Json>[],
  'GET /handover-work': (_) => handoverWork(),
  'GET /money': (_) => money(),
  'GET /payouts': (_) => page([]),
  'GET /opening': (_) => {'statement': null, 'requests': <Json>[]},
  'GET /help': (_) => help(),
  'GET /late-shipments': (_) => <Json>[],
  'GET /keys': (_) => {'keys': <Json>[], 'asks': <Json>[], 'guideUrl': '', 'canGoLive': true},
  'GET /tickets': (_) => page([]),
  'GET /tickets/attention': (_) => const Refusal(404, 'not_found', 'غير متاح'),
  'GET /assistant': (_) => const Refusal(404, 'not_found', 'القسم غير موجود'),
  'POST /quote': (_) => {'fee': 5000},
  'GET /customers': (_) => <Json>[],
  'POST /customer-lookups': (_) => const Refusal(404, 'not_found', 'القسم غير موجود'),
};

Json apiKey({int id = 5, String mode = 'test', Json over = const {}}) => {
  'id': id,
  'name': 'متجر الموقع',
  'mode': mode,
  'work': 'store',
  'powers': ['fee.read'],
  'stores': null,
  'addresses': <String>[],
  'tail': 'x7Qa',
  'createdAt': '2026-12-26T07:00:00Z',
  'lastUsedAt': null,
  'oldWorksUntil': null,
  'pausedAt': null,
  'webhook': null,
  'isPartner': false,
  'takesMoney': false,
  ...over,
};

Json member({
  int id = 5,
  String fullName = 'كرار عادل',
  String job = 'order_entry',
  List<String> powers = const [],
  String state = 'active',
  bool canManage = true,
}) => {
  'id': id,
  'fullName': fullName,
  'phone': '07700000005',
  'job': job,
  'powers': powers,
  'allStores': false,
  'stores': [stores.first],
  'onlyOwn': false,
  'governorates': <String>[],
  'discountPerShipment': 10000,
  'discountPerDay': 100000,
  'state': state,
  'stopReason': state == 'stopped' ? 'team' : null,
  'lastSeenAt': null,
  'canText': 'التتبع',
  'cannotText': 'رؤية الأجرة',
  'canManage': canManage,
};

/// ما بقي على من يدخل. لا شيء يعني أنه دخل
Json login({
  bool needsCode = false,
  String codeFrom = 'message',
  bool needsPassword = false,
  bool linksApp = false,
  Json? setup,
}) => {
  'needsCode': needsCode,
  'codeFrom': codeFrom,
  'needsPassword': needsPassword,
  'linksApp': linksApp,
  'setup': setup,
};

Json team(List<Json> members, {String codeFrom = 'message'}) => {
  'codeFrom': codeFrom,
  'members': members,
  'jobs': ['store_manager', 'order_entry', 'packing', 'customer_service', 'accountant', 'viewer'],
  'stores': stores,
};

/// خطوط كل ما على الشاشة. خط لا يأتي مع التطبيق يعني أن الهاتف اختار خطه
Set<String?> fontsShown(WidgetTester tester) => {
  for (final text in tester.widgetList<RichText>(find.byType(RichText)))
    if (text.text.toPlainText().trim().isNotEmpty) text.text.style?.fontFamily,
}..remove('MaterialIcons');

/// يكتب بلوحة الأرقام كمن يعمل على حاسبة، بعد أن يمسح ما كان
Future<void> typeOnPad(WidgetTester tester, String digits) async {
  final pad = tester.widget<TypingPad>(find.byType(TypingPad));
  for (var left = digitsOf(pad.field.text).length; left > 0; left--) {
    await tester.sendKeyEvent(LogicalKeyboardKey.backspace);
  }
  for (final digit in digits.split('')) {
    await tester.sendKeyEvent(LogicalKeyboardKey.digit0, character: digit);
  }
  await tester.pumpAndSettle();
}

/// اللمحة بعد الحفظ تنتهي وحدها. لمسة على اسم الزبون تتخطاها
Future<void> passSaved(WidgetTester tester, String name) async {
  await tester.tap(find.text('حُفظت $name'));
  await tester.pumpAndSettle();
}

Future<void> pasteMessage(WidgetTester tester, String message) async {
  await tester.tap(find.text('الصق رسالة الزبون'));
  await tester.pumpAndSettle();
  await tester.enterText(find.byType(TextField), message);
  await tester.pumpAndSettle();
  await tester.tap(find.text('رتّبها'));
  await tester.pumpAndSettle();
}
