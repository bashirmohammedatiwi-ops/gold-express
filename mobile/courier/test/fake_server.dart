/// سيرفر في الذاكرة، ومعه ما وصله، ويُقطع عنه الإنترنت متى شئنا
library;

import 'dart:convert';

import 'package:courier/location.dart';
import 'package:courier/main.dart';
import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';

/// صورة حقيقية من نقطة واحدة
const _pixel =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

typedef Answer = Object Function(Json body);

class Refusal {
  const Refusal(
    this.status,
    this.code,
    this.message, [
    this.fields = const {},
    this.choices = const [],
  ]);
  final int status;
  final String code;
  final String message;
  final Map<String, String> fields;
  final List<Json> choices;
}

/// هاتف فيه مندوب دخل من قبل، أو لا أحد
class Phone {
  Phone({Map<String, Answer> answers = const {}, this.day = const {}}) {
    FlutterSecureStorage.setMockInitialValues({});
    // كل اختبار هاتف جديد بقاعدته
    driftRuntimeOptions.dontWarnAboutMultipleDatabases = true;
    this.answers.addAll(answers);
  }

  final Map<String, Answer> answers = {};

  /// ما يرسله السيرفر الآن من قائمته
  Json day;
  bool isOffline = false;

  /// null: تُحفظ كل صورة
  Refusal? photoAnswer;
  final List<(String, Json)> received = [];

  /// null: لم يسمح بموقعه
  ({double lat, double lng})? here;
  bool isLocationBlocked = false;

  /// ما أمام الكاميرا الآن
  String label = '';

  final store = PhoneStore(
    DatabaseConnection(NativeDatabase.memory(), closeStreamsSynchronously: true),
  );

  Json lastTo(String call) => received.lastWhere((one) => one.$1 == call).$2;
  int countTo(String call) => received.where((one) => one.$1 == call).length;

  /// كل ما وصل من النتائج، بترتيب وصوله
  List<Json> get results => [
    for (final (call, body) in received)
      if (call == 'POST /courier-app/results') ...(body['results'] as List).cast<Json>(),
  ];

  Future<http.Response> _answer(http.Request request) async {
    if (isOffline) throw http.ClientException('no network');
    final call = '${request.method} ${request.url.path.replaceFirst('/api', '')}';
    final isFile = request.headers['content-type']?.startsWith('image/') ?? false;
    final body = request.bodyBytes.isEmpty || isFile
        ? {...request.url.queryParameters}
        : jsonDecode(request.body) as Json;
    received.add((call, body));
    final answer = answers[call]?.call(body) ?? _usual(call, body);
    if (answer == null) fail('no answer for $call');
    final (status, content) = answer is Refusal
        ? (
            answer.status,
            {
              'code': answer.code,
              'message': answer.message,
              'fields': answer.fields,
              if (answer.choices.isNotEmpty) 'choices': answer.choices,
            },
          )
        : (200, answer);
    return http.Response.bytes(utf8.encode(jsonEncode(content)), status);
  }

  Object? _usual(String call, Json body) => switch (call) {
    'GET /courier-app/day' => day,
    'GET /courier-app/days' => {'items': <Json>[], 'nextCursor': null},
    'POST /courier-app/results' => [
      for (final one in (body['results'] as List).cast<Json>())
        {'requestId': one['requestId'], 'outcome': 'saved', 'message': null},
    ],
    _ when call.startsWith('PUT /courier-app/photos/') => photoAnswer ?? <String, Object?>{},
    _ => null,
  };

  Widget get app => ProviderScope(
    overrides: [
      storeProvider.overrideWithValue(store),
      cameraProvider.overrideWithValue(
        (onCode) => TextButton(onPressed: () => onCode(label), child: const Text('الكاميرا')),
      ),
      locateProvider.overrideWithValue((_) async => here),
      locationBlockedProvider.overrideWith((ref) async => isLocationBlocked),
      takePhotoProvider.overrideWithValue((_) async => TakenPhoto(base64Decode(_pixel))),
      apiProvider.overrideWith(
        (ref) => Api(
          address: 'https://server.test',
          client: MockClient(_answer),
          onSignedOut: ref.read(signedOutProvider.notifier).again,
        ),
      ),
    ],
    child: const CourierApp(),
  );
}

const approvalKey = 'dGVzdC1rZXk';
const courierId = '3f1f0c55-9d0e-4c5b-8a60-3f0c3a0a0001';

Json me({String stage = 'ready', List<String> permissions = const ['shipments.carry']}) => {
  'stage': stage,
  'user': {
    ...{'id': courierId, 'fullName': 'حسين كاظم', 'phone': '07700000006'},
    ...{'role': 'courier', 'roleLabel': 'مندوب', 'requiresMfa': false, 'scope': 'branch'},
    ...{'regionId': null, 'regionName': null, 'branchId': 1, 'branchName': 'فرع النجف'},
    ...{'mfaEnabled': false, 'permissions': permissions, 'isMoving': false},
  },
};

Json stop(
  String number,
  String name, {
  int amount = 50000,
  String area = 'حي السعد',
  Json over = const {},
}) => {
  ...{
    'number': number,
    'otherNumbers': <String>[],
    'state': 'to_visit',
    'merchantName': 'أزياء ليان',
    'storeName': null,
  },
  ...{'recipientName': name, 'phone': '07705550121', 'phone2': null, 'governorate': 'najaf'},
  ...{'areaName': area, 'address': 'قرب جامع السلام', 'notes': null, 'description': 'قميص'},
  ...{'pieces': 1, 'allowOpen': true, 'codAmount': amount, 'value': amount, 'visit': 1},
  ...{'isFromBefore': false, 'dayNumber': 1, 'failureReason': null, 'postponedTo': null},
  ...{'postponeUntil': '2026-12-29', 'returnReason': null, 'changes': <Json>[]},
  ...{'customerPlace': null, 'trackingUrl': 'https://dahab.test/t/abc'},
  ...{
    ...{'needs': 'result', 'isShown': false},
    'askedAmount': null,
    'back': null,
    'proof': {'need': 'none', 'code': null},
  },
  ...over,
};

Json day(List<Json> stops, {String state = 'working', Json over = const {}}) => {
  ...{'at': '2026-12-26T07:00:00.000Z', 'courierId': courierId, 'courierName': 'حسين كاظم'},
  'approvalKey': approvalKey,
  ...{
    'branchName': 'فرع النجف',
    'branchPhone': '07700001000',
    'emergencyPhone': '911',
    'day': '2026-12-26',
  },
  ...{'state': state, 'delivered': 0, 'cash': 0, 'commission': 0, 'maxVisits': 3},
  'offer': {'fresh': 0, 'kept': 0, 'amount': 0},
  'stops': stops,
  ...{'missing': <Json>[], 'cashClosing': null, 'errands': errands()},
  'reports': <Json>[],
  ...over,
};

Json errands({List<Json> pickups = const [], List<Json> counts = const [], int taken = 0}) => {
  ...{'pickups': pickups, 'counts': counts, 'taken': taken},
};

/// التطبيق مفتوح على قائمته، ومن دخل من قبل
Future<Phone> openDay(
  WidgetTester tester,
  Json content, {
  Map<String, Answer> answers = const {},
}) async {
  final phone = Phone(answers: answers, day: content);
  await phone.store.keepAccount(courierId, me());
  await tester.pumpWidget(phone.app);
  await tester.pumpAndSettle();
  return phone;
}

/// ثانية بعد فتح شاشة الزبون، ثم الضغط
Future<void> press(WidgetTester tester, String label) async {
  await tester.pump(const Duration(seconds: 1));
  await tester.ensureVisible(find.text(label));
  await tester.tap(find.text(label));
  await tester.pumpAndSettle();
}

/// يسحب المقبض إلى آخره، بعد ثانية من فتح الشاشة
Future<void> slide(
  WidgetTester tester,
  String label, {
  double part = 1,
  bool waits = true,
  bool settles = true,
}) async {
  if (waits) await tester.pump(const Duration(seconds: 1));
  final track = tester.getRect(find.widgetWithText(SlideToConfirm, 'اسحب: $label'));
  final knob = track.centerRight - const Offset(38, 0);
  await tester.dragFrom(knob, Offset(-(track.width - 76) * part, 0));
  if (settles) {
    await tester.pumpAndSettle();
  } else {
    for (var frame = 0; frame < 5; frame++) {
      await tester.pump(const Duration(milliseconds: 20));
    }
  }
}

/// الإقفال من «نقدي»
Future<void> openClosingScreen(WidgetTester tester) async {
  await tester.tap(find.text('نقدي'));
  await tester.pumpAndSettle();
  await tester.tap(find.byIcon(LucideIcons.moon));
  await tester.pumpAndSettle();
}
