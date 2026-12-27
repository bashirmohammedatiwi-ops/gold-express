import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../shipments/shipment_data.dart';

extension Changing on OwnShipment {
  OwnChange? changeOf(ChangeKind kind) => changes.where((one) => one.kind == kind).firstOrNull;

  /// null إذا لا يُطلب الآن: ليس لهذا الموظف، أو يمنعه حال الشحنة، أو طُلب وينتظر
  OwnChangeOption? optionOf(ChangeKind kind) => changeOf(kind)?.tone == OwnTone.waiting
      ? null
      : options.where((one) => one.kind == kind && one.way != ChangeWay.no).firstOrNull;
}

/// يرسل التغيير، ويقول ما جرى له
mixin AskingChange<W extends ConsumerStatefulWidget> on ConsumerState<W>, Submitting<W> {
  /// نفسه عند إعادة المحاولة، فلا يُسجل تغييران
  String _requestId = const Uuid().v4();

  Future<bool> askChange(
    OwnShipment shipment,
    ChangeKind kind,
    String? value, {
    String? code,
    bool toStaff = false,
  }) async {
    late OwnShipment after;
    final isDone = await submit(() async {
      after = OwnShipment.fromJson(
        await ref.read(apiProvider).post('/merchant-app/shipments/${shipment.number}/changes', {
          'requestId': _requestId,
          'kind': kind.code,
          'value': value,
          'reason': null,
          'code': ?code,
          'toStaff': toStaff,
        }),
      );
    });
    if (!mounted || !isDone) return false;
    _requestId = const Uuid().v4();
    refreshShipments(ref);
    // ما ينتظر أو رُفض يقوله ملف الشحنة نفسه
    if (after.changeOf(kind) == null) showToast(context, 'تغيّر');
    return true;
  }
}
