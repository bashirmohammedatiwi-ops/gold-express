import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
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

/// هاتف لا يفتح خزنته للقراءة حيناً، كما يحدث بعد تشغيله مباشرة
class LockedStorage extends TestFlutterSecureStoragePlatform {
  LockedStorage() : super({});
  bool isLocked = false;
  bool isAllLocked = false;

  @override
  Future<String?> read({required String key, required Map<String, String> options}) =>
      isAllLocked || (isLocked && key == 'kept_shipments')
      ? throw PlatformException(code: 'locked')
      : super.read(key: key, options: options);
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

  test('لم تُفتح الخزنة حين بدأ: ما يُحفظ بعدها لا يمحو ما كان فيها، ويجتمعان حين تُفتح', () async {
    final storage = LockedStorage();
    FlutterSecureStoragePlatform.instance = storage;
    Future<List<String>> opened(Future<void> Function(KeptShipments kept) work) async {
      final phone = ProviderContainer(overrides: [meProvider.overrideWith(_NoOne.new)])
        ..listen(keptShipmentsProvider, (_, _) {});
      await phone.read(keptShipmentsProvider.future);
      await work(phone.read(keptShipmentsProvider.notifier));
      final all = phone.read(keptShipmentsProvider).requireValue;
      phone.dispose();
      return [for (final one in all) one.requestId];
    }

    await opened((kept) => kept.keep(shipment('قديمة')));
    storage.isLocked = true;
    expect(await opened((kept) => kept.keep(shipment('جديدة'))), ['جديدة']);
    expect(await opened((_) async {}), ['جديدة']);
    final all = opened((kept) async {
      storage.isLocked = false;
      await kept.keep(shipment('ثالثة'));
    });
    expect(await all, ['قديمة', 'جديدة', 'ثالثة']);
    expect(await opened((kept) => kept.drop('جديدة')), ['قديمة', 'ثالثة']);
    expect(await opened((_) async {}), ['قديمة', 'ثالثة']);

    // لا يُفتح شيء: يُقال له ولا يُكتب فوق ما في المكانين
    storage.isLocked = true;
    await opened((kept) => kept.keep(shipment('رابعة')));
    storage.isAllLocked = true;
    await opened((kept) async {
      await expectLater(kept.keep(shipment('خامسة')), throwsA(isA<ApiFailure>()));
      await kept.drop('أُرسلت مباشرة');
    });
    storage
      ..isLocked = false
      ..isAllLocked = false;
    expect(await opened((_) async {}), ['قديمة', 'ثالثة', 'رابعة']);
  });
}
