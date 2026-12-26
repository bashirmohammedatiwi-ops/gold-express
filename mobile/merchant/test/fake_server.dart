/// سيرفر في الذاكرة لاختبار الشاشات، ومعه ما وصله
library;

import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/main.dart';

/// هاتف لم يُحفظ فيه شيء
void startEmptyPhone() => FlutterSecureStorage.setMockInitialValues({});

typedef Answer = Object Function(Json body);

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

  Json lastTo(String call) => received.lastWhere((one) => one.$1 == call).$2;

  Future<http.Response> _answer(http.Request request) async {
    final path = request.url.path.replaceFirst('/api/merchant-app', '');
    final call = '${request.method} $path';
    final body = request.body.isEmpty ? <String, dynamic>{} : jsonDecode(request.body) as Json;
    received.add((call, body));
    final answer = answers[call]?.call(body);
    if (answer == null) fail('no answer for $call');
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
          onSignedOut: ref.read(signedOutProvider.notifier).again,
        ),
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

Json me({String job = 'owner', List<String> powers = _ownerPowers, List<Json> invites = const []}) {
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
      'powers': powers,
      'allStores': job == 'owner',
      'stores': job == 'owner' ? <Json>[] : [stores.first],
      'onlyOwn': false,
      'discountPerShipment': 0,
      'discountPerDay': 0,
    },
  };
}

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
  'discountPerShipment': 10000,
  'discountPerDay': 100000,
  'state': state,
  'stopReason': state == 'stopped' ? 'team' : null,
  'lastSeenAt': null,
  'canManage': canManage,
};

Json team(List<Json> members) => {
  'members': members,
  'jobs': ['store_manager', 'order_entry', 'packing', 'customer_service', 'accountant', 'viewer'],
  'stores': stores,
};

/// خطوط كل ما على الشاشة. خط لا يأتي مع التطبيق يعني أن الهاتف اختار خطه
Set<String?> fontsShown(WidgetTester tester) => {
  for (final text in tester.widgetList<RichText>(find.byType(RichText)))
    if (text.text.toPlainText().trim().isNotEmpty) text.text.style?.fontFamily,
}..remove('MaterialIcons');
