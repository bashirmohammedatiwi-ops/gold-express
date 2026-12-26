import 'package:courier/store/heard_approvals.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';

/// القيم نفسها في comes-back.test.ts عند السيرفر. اختلافهما يعني رموزاً لا يقبلها الهاتف
void main() {
  const key = 'dGVzdC1rZXk';

  test('يحسب الرمز كما يحسبه السيرفر', () {
    const partial = Wish(kind: AmountKind.partial, amount: 30000, pieces: 2);
    expect(approvalCode(key, 'DX-1', partial), '989153');
    expect(approvalCode(key, 'DX-1', const Wish(kind: AmountKind.amount, amount: 45000)), '791903');
  });
}
