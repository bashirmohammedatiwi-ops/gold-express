import 'package:courier/help/my_report.dart';
import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

KeptReport _local(String requestId, {bool sent = false, String? refusal}) => KeptReport(
  requestId: requestId,
  courierId: courierId,
  kind: CourierReportKind.danger,
  at: DateTime.utc(2026, 12, 26),
  isSent: sent,
  refusal: refusal,
);

void main() {
  test('اختفاء بلاغ مرسل من يوم المندوب لا يعيده إلى الانتظار من ذاكرة الهاتف', () {
    final empty = CourierDay.fromJson(day([]));
    expect(reportsOf(empty, [_local('closed', sent: true)]), isEmpty);
    final visible = reportsOf(empty, [
      _local('old', sent: true),
      _local('pending'),
      _local('rejected', refusal: 'لم يُقبل البلاغ'),
    ]);
    expect(visible.map((row) => row.kept?.requestId), ['pending', 'rejected']);
    expect(visible.first.isAwaited, isTrue);
    expect(visible.last.refusal, 'لم يُقبل البلاغ');
    expect(visible.last.isAwaited, isFalse);
  });
  test('رد الفرع يظهر مرة واحدة ولو بقي البلاغ في الهاتف لإرسال الموقع', () {
    final current = CourierDay.fromJson(
      day(
        [],
        over: {
          'reports': [
            {
              'requestId': 'answered',
              'kind': 'danger',
              'at': '2026-12-26T08:00:00.000Z',
              'caseId': 7,
              'hasLocation': false,
              'answer': 'المشرف في الطريق',
              'answeredByName': 'سعد',
            },
          ],
        },
      ),
    );
    for (final sent in [true, false]) {
      final visible = reportsOf(current, [_local('answered', sent: sent)]);
      expect(visible.single.answer, 'المشرف في الطريق');
      expect(visible.single.isAwaited, isFalse);
      expect(visible.single.kept, isNull);
    }
  });
}
