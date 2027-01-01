import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/test/test_flutter_secure_storage_platform.dart';
import 'package:flutter_secure_storage_platform_interface/flutter_secure_storage_platform_interface.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:merchant/session/me.dart';
import 'package:merchant/shipments/kept_shipments.dart';

/// هاتف يأخذ وقتاً في كل كتابة، كالحقيقي
class SlowStorage extends TestFlutterSecureStoragePlatform {
  SlowStorage() : super({});

  @override
  Future<void> write({
    required String key,
    required String value,
    required Map<String, String> options,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 20));
    await super.write(key: key, value: value, options: options);
  }
}

KeptShipment shipment(String id) => KeptShipment(
  memberId: 1,
  writerName: 'علي',
  pass: 'x',
  writtenAt: '2026-12-26T09:00:00Z',
  shipment: {'requestId': id, 'recipientName': id},
);

class _NoOne extends Me {
  @override
  Future<MemberMe?> build() async => null;
}

void main() {
  for (final gap in [0, 5, 15, 40]) {
    test('حُفظت واحدة وحُذفت التي وصلت بعدها بـ$gap: لا تضيع الجديدة', () async {
      FlutterSecureStoragePlatform.instance = SlowStorage();
      ProviderContainer phone() =>
          ProviderContainer(overrides: [meProvider.overrideWith(_NoOne.new)]);
      final first = phone()..listen(keptShipmentsProvider, (_, _) {});
      final kept = first.read(keptShipmentsProvider.notifier);
      await kept.keep(shipment('وصلت'));
      final saving = kept.keep(shipment('جديدة'));
      await Future<void>.delayed(Duration(milliseconds: gap));
      await Future.wait([saving, kept.drop('وصلت')]);
      first.dispose();

      // وفي الهاتف نفسه، لا على الشاشة وحدها
      final reopened = phone();
      final left = await reopened.read(keptShipmentsProvider.future);
      expect([for (final one in left) one.requestId], ['جديدة']);
      reopened.dispose();
    });
  }
}
