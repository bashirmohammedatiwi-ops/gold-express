import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../session/me.dart';

/// شحنة كُتبت والإنترنت مقطوع. تبقى مشفرة في الهاتف حتى يستلمها السيرفر
class KeptShipment {
  const KeptShipment({
    required this.memberId,
    required this.writtenAt,
    required this.shipment,
    this.problem,
  });

  factory KeptShipment.fromJson(Json json) => KeptShipment(
    memberId: json['memberId'] as int,
    writtenAt: json['writtenAt'] as String,
    shipment: json['shipment'] as Json,
    problem: json['problem'] as String?,
  );

  /// أين كان يعمل من كتبها
  final int memberId;
  final String writtenAt;

  /// كما تُرسل، ومعها رقم الطلب
  final Json shipment;

  /// رفضها السيرفر، فتنتظر من يصححها
  final String? problem;

  String get requestId => shipment['requestId'] as String;
  String get recipientName => shipment['recipientName'] as String;

  KeptShipment refused(String why) =>
      KeptShipment(memberId: memberId, writtenAt: writtenAt, shipment: shipment, problem: why);

  Json toJson() => {
    'memberId': memberId,
    'writtenAt': writtenAt,
    'shipment': shipment,
    'problem': problem,
  };
}

enum _Sent {
  /// استلمها السيرفر، فلا تبقى هنا
  done,

  /// تبقى، ويأتي دور ما بعدها
  stays,

  /// لا فائدة من إرسال ما بعدها الآن
  noConnection,
}

class KeptShipments extends AsyncNotifier<List<KeptShipment>> {
  static const _storage = FlutterSecureStorage();
  static const _key = 'kept_shipments';
  bool _isSending = false;

  /// ليست له جلسة تُرسل بها، ولم يخرج من عمله. تنتظر دخوله، فلا نسأل عنها كل مرة
  final _waitForSignIn = <String>{};

  @override
  Future<List<KeptShipment>> build() async {
    ref.listen(meProvider, (_, _) => _waitForSignIn.clear());
    final saved = await _storage.read(key: _key);
    if (saved == null) return const [];
    return [for (final one in jsonDecode(saved) as List) KeptShipment.fromJson(one as Json)];
  }

  /// المصححة تحل محل نفسها
  Future<void> keep(KeptShipment kept) => _write((all) => [..._without(all, kept.requestId), kept]);
  Future<void> drop(String requestId) async {
    if (!(await future).any((one) => one.requestId == requestId)) return;
    await _write((all) => _without(all, requestId).toList());
  }

  /// ترسل ما ينتظر بترتيب كتابته. ترجع true إذا وصل شيء منها
  Future<bool> send() async {
    if (_isSending) return false;
    _isSending = true;
    var isAnySent = false;
    try {
      for (final one in await future) {
        if (one.problem != null) continue;
        switch (await _send(one)) {
          case _Sent.done:
            await drop(one.requestId);
            isAnySent = true;
          case _Sent.stays:
            continue;
          case _Sent.noConnection:
            return isAnySent;
        }
      }
    } finally {
      _isSending = false;
    }
    return isAnySent;
  }

  Future<_Sent> _send(KeptShipment one) async {
    final me = ref.read(meProvider);
    // لم نعرف بعد من دخل
    if (!me.hasValue) return _Sent.noConnection;
    if (me.value?.current?.memberId != one.memberId) return _toOwner(one, null);
    try {
      await ref.read(apiProvider).post('/merchant-app/shipments', one.shipment);
      return _Sent.done;
    } on ApiFailure catch (failure) {
      return switch (failure.status) {
        401 || 403 => _toOwner(one, failure.status == 403 ? failure.message : null),
        _ => _refused(one, failure),
      };
    }
  }

  /// من خرج من عمله لا يُنشئ، فتصل صاحب الحساب ليقرر. و[why] سبب رفضها ممن ما زال يعمل
  Future<_Sent> _toOwner(KeptShipment one, String? why) async {
    if (_waitForSignIn.contains(one.requestId)) return _Sent.stays;
    try {
      await ref.read(apiProvider).post('/merchant-app/late-shipments', {
        'memberId': one.memberId,
        'writtenAt': one.writtenAt,
        'shipment': one.shipment,
      });
      return _Sent.done;
    } on ApiFailure catch (failure) {
      if (_isPassing(failure)) return _Sent.noConnection;
      _waitForSignIn.add(one.requestId);
      if (why != null) await keep(one.refused(why));
      return _Sent.stays;
    }
  }

  Future<_Sent> _refused(KeptShipment one, ApiFailure failure) async {
    if (_isPassing(failure)) return _Sent.noConnection;
    await keep(one.refused(failure.fields.values.firstOrNull ?? failure.message));
    return _Sent.stays;
  }

  /// يزول وحده: لا اتصال، أو السيرفر مشغول
  static bool _isPassing(ApiFailure failure) =>
      failure.status == 0 || failure.status == 429 || failure.status >= 500;

  static Iterable<KeptShipment> _without(List<KeptShipment> all, String requestId) =>
      all.where((one) => one.requestId != requestId);

  Future<void> _write(List<KeptShipment> Function(List<KeptShipment> all) change) async {
    final all = change(await future);
    await _storage.write(key: _key, value: jsonEncode(all));
    state = AsyncData(all);
  }
}

final keptShipmentsProvider = AsyncNotifierProvider<KeptShipments, List<KeptShipment>>(
  KeptShipments.new,
);

/// ما كتبه هو في مكان عمله هذا. ما كُتب في مكان آخر لا يظهر هنا
final keptHereProvider = Provider<List<KeptShipment>>((ref) {
  final memberId = ref.watch(workplaceProvider);
  final all = ref.watch(keptShipmentsProvider).value ?? const [];
  return [
    for (final one in all)
      if (one.memberId == memberId) one,
  ];
});
