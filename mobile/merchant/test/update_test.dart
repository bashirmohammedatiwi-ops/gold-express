import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

/// ما تركته النسخة السابقة (bb06bf07) في الهاتف، كما كانت تكتبه
Json _kept(String id, String name, {String? problem}) => {
  ...{'memberId': 1, 'writerName': 'ليان سعد', 'pass': '1.20000.mark'},
  'writtenAt': DateTime.now().toUtc().toIso8601String(),
  'shipment': {
    ...{'requestId': id, 'storeId': 1, 'reference': '', 'recipientName': name},
    ...{'recipientPhone': '07705550121', 'recipientPhone2': null, 'governorate': 'basra'},
    ...{'areaId': 11, 'address': 'قرب جامع الرشيد', 'codAmount': 45000, 'declaredValue': null},
    ...{'pieces': 1, 'description': '', 'goods': <Json>[], 'notes': '', 'allowOpen': false},
    ...{'moreParcels': <Json>[], 'photoIds': <int>[]},
  },
  'problem': problem,
};

void main() {
  Future<FakeServer> update(WidgetTester tester, Map<String, String> left) async {
    FlutterSecureStorage.setMockInitialValues(left);
    final server = FakeServer({'GET /me': (_) => me(), 'POST /shipments': (_) => shipmentFile()});
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    return server;
  }

  testWidgets('حُدّث التطبيق فوق القديم: يبقى داخلاً، وما كتبه يُرسل مرة، والمرفوض ينتظره', (
    tester,
  ) async {
    final server = await update(tester, {
      'session': '{"dahab_merchant":"old-session"}',
      'kept_shipments': jsonEncode([
        _kept('a', 'سارة جبار'),
        _kept('b', 'علي كريم', problem: 'لا نوصل إليها بعد'),
      ]),
      // أدوات بأسماء لم تعد موجودة، ومعها واحدة باقية
      'merchant_actions_v1_1': 'create,printQueue,customers',
    });
    expect(find.text('أين طلباتك الآن'), findsOneWidget);
    expect(server.allTo('POST /shipments').single['requestId'], 'a');
    expect(find.text('لم تُقبل: 1'), findsOneWidget);
    expect(find.text('زبائني'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('محفوظ لا يُقرأ: لا يضيع ما بجانبه، ولا يمنع حفظ طلب جديد', (tester) async {
    final server = await update(tester, {
      'kept_shipments': jsonEncode([
        {'memberId': 'x'},
        _kept('a', 'سارة جبار'),
      ]),
    });
    expect(server.allTo('POST /shipments').single['requestId'], 'a');
    final saved = await const FlutterSecureStorage().read(key: 'kept_shipments');
    expect(saved, '[]');
  });
}
