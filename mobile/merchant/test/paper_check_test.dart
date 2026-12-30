import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:merchant/scan/paper_check.dart';

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  Api server(Object Function(Json) reply) => Api(
    address: 'https://server.test',
    client: MockClient((request) async {
      expect(request.method, 'POST');
      expect(request.url.path, '/api/merchant-app/paper-check');
      final body = jsonDecode(utf8.decode(request.bodyBytes)) as Json;
      return http.Response.bytes(utf8.encode(jsonEncode(reply(body))), 200);
    }),
  );

  Matcher failure(String code) => throwsA(isA<ApiFailure>().having((e) => e.code, 'code', code));

  test('يتذكر السطر الأصلي ويجمع الملصق والوصل لنفس الطلب بلا حسم الوصل المشترك', () async {
    final api = server((body) {
      expect(body, {
        'storeId': 2,
        'codes': ['١٢٣', 'a5', 'A5', 'label', 'x'],
      });
      return [
        {'status': 'matched', 'number': '001'},
        {'status': 'many'},
        {'status': 'matched', 'number': '002'},
        {'status': 'matched', 'number': '001'},
        {'status': 'unknown'},
      ];
    });
    final rows = await checkPapers(api, '\r\n ١٢٣ \n12 3\ra5\nA5\nlabel\nx\nx', storeId: 2);
    expect(
      [for (final r in rows) (r.line, r.code, r.status, r.number, r.first)],
      [
        (2, '١٢٣', PaperStatus.matched, '001', null),
        (3, '12 3', PaperStatus.duplicate, null, 2),
        (4, 'a5', PaperStatus.many, null, null),
        (5, 'A5', PaperStatus.matched, '002', null),
        (6, 'label', PaperStatus.duplicate, null, 2),
        (7, 'x', PaperStatus.unknown, null, null),
        (8, 'x', PaperStatus.duplicate, null, 7),
      ],
    );
  });

  test('الحد يشمل المكرر، ولا يُرسل إدخال فارغ أو أطول من المسموح', () async {
    final api = server((_) => fail('يجب ألا يرسل إدخالاً مرفوضاً'));
    for (final input in [' \r\n ', 'x' * 121, '123\n' * 51]) {
      await expectLater(checkPapers(api, input), failure('paper_input'));
    }
  });

  test('خمسون سطراً مقبولة وتُرسل الأرقام المختلفة وحدها', () async {
    final api = server((body) {
      expect(body, {
        'storeId': null,
        'codes': ['x' * 120],
      });
      return [
        {'status': 'unknown'},
      ];
    });
    final rows = await checkPapers(api, List.filled(50, 'x' * 120).join('\n'));
    expect(rows, hasLength(50));
    expect(rows.last.first, 1);
  });

  test('لا تعرض نتيجة جزئية إذا نقص الرد أو تعذّر فهمه', () async {
    for (final result in [
      <Json>[],
      [
        {'status': 'matched'},
      ],
      [
        {'status': 'other'},
      ],
      {'status': 'unknown'},
    ]) {
      await expectLater(checkPapers(server((_) => result), 'ABC'), failure('paper_result'));
    }
  });
}
