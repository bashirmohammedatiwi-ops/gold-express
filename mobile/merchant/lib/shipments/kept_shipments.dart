import 'dart:async';
import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../session/me.dart';

/// شحنة كُتبت والإنترنت مقطوع. تبقى مشفرة في الهاتف حتى يستلمها السيرفر
class KeptShipment {
  const KeptShipment({
    required this.memberId,
    required this.writerName,
    required this.pass,
    required this.writtenAt,
    required this.shipment,
    this.problem,
  });

  /// يكتبها [writer] الآن
  KeptShipment.by(MemberNow writer, this.shipment)
    : memberId = writer.memberId,
      writerName = writer.fullName,
      pass = writer.writerPass,
      writtenAt = DateTime.now().toUtc().toIso8601String(),
      problem = null;

  factory KeptShipment.fromJson(Json json) => KeptShipment(
    memberId: json['memberId'] as int,
    writerName: json['writerName'] as String,
    pass: json['pass'] as String,
    writtenAt: json['writtenAt'] as String,
    shipment: json['shipment'] as Json,
    problem: json['problem'] as String?,
  );

  /// أين كان يعمل من كتبها
  final int memberId;
  final String writerName;

  /// تقول للسيرفر من كتبها، ولو خرج من عمله ودخل زميله من هذا الهاتف
  final String pass;
  final String writtenAt;

  /// كما تُرسل، ومعها رقم الطلب
  final Json shipment;

  /// رفضها السيرفر، فتنتظر من يصححها
  final String? problem;

  /// رُفضت ولم يصححها أحد شهراً، فلا يبقى هاتف الزبون هنا
  bool get isForgotten =>
      problem != null &&
      DateTime.now().difference(DateTime.parse(writtenAt)) > const Duration(days: lateDays);

  String get requestId => shipment['requestId'] as String;
  String get recipientName => shipment['recipientName'] as String;

  KeptShipment refused(String why) => KeptShipment(
    memberId: memberId,
    writerName: writerName,
    pass: pass,
    writtenAt: writtenAt,
    shipment: shipment,
    problem: why,
  );

  Json toJson() => {
    'memberId': memberId,
    'writerName': writerName,
    'pass': pass,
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

  /// ما كُتب والمكان الأول مغلق. يعود إليه حين يُفتح
  static const _besideKey = 'kept_shipments_beside';

  /// يبقى ما كتبه على الشاشة، فيعيد. والحفظ فوق ما لا نراه يمحو طلباً آخر
  static const _nowhere = ApiFailure(
    0,
    'phone_locked',
    'لم يستطع هاتفك حفظ الطلب الآن. انتظر قليلاً ثم اضغط الحفظ مرة ثانية.',
  );
  bool _isSending = false;

  /// ليست له جلسة تُرسل بها، ولم يخرج من عمله. تنتظر دخوله، ونسأل كل ساعة: قد يوقفه صاحب
  /// الحساب وزميله باقٍ على هذا الهاتف
  final _waitForSignIn = <String>{};
  static const _askAgainAfter = Duration(hours: 1);
  Timer? _askAgain;

  /// آخر كتابة في الهاتف. التي بعدها تنتظرها، فلا تكتب واحدة فوق ما حفظته الأخرى
  Future<void> _lastWrite = Future.value();

  @override
  Future<List<KeptShipment>> build() async {
    ref
      ..listen(meProvider, (_, _) => _waitForSignIn.clear())
      ..onDispose(() => _askAgain?.cancel());
    return _readKept();
  }

  /// ما لا يفتحه الهاتف الآن. فشلٌ قد يزول، فلا يُكتب فوق ما فيه ولا يُحذف
  Set<String> _locked = {};

  Future<List<KeptShipment>> _readKept() async {
    final main = await _readAt(_key);
    final beside = await _readAt(_besideKey);
    _locked = {if (main == null) _key, if (beside == null) _besideKey};
    return _joined(main ?? const [], beside ?? const []);
  }

  /// null: لم يفتحه الهاتف. وما كتبته نسخة أخرى ولا نفهمه لا يمنع حفظ ما بعده
  static Future<List<KeptShipment>?> _readAt(String key) async {
    try {
      final saved = await _storage.read(key: key);
      return [for (final one in jsonDecode(saved ?? '[]') as List) ?_kept(one)];
    } on PlatformException {
      return null;
    } on FormatException {
      return const [];
    }
  }

  static List<KeptShipment> _joined(List<KeptShipment> first, List<KeptShipment> second) => [
    for (final one in first)
      if (!second.any((other) => other.requestId == one.requestId)) one,
    ...second,
  ];

  static KeptShipment? _kept(Object? one) {
    try {
      return KeptShipment.fromJson(one as Json);
    } on TypeError {
      return null;
    }
  }

  /// المصححة تحل محل نفسها
  Future<void> keep(KeptShipment kept) => _write((all) => [..._without(all, kept.requestId), kept]);

  /// ما أُرسل مباشرة لم يُحفظ، فلا يُفتح له شيء
  Future<void> drop(String requestId) async {
    if (!(await future).any((one) => one.requestId == requestId)) return;
    await _write((all) => _without(all, requestId).toList());
  }

  /// هل يُرسل الآن ما يكتبه [memberId]؟ فُتح تطبيقه من الهاتف، فنتأكد أولاً أنه ما زال هو
  Future<bool> mayPost(int memberId) async {
    if (ref.read(serverAnsweredProvider)) return true;
    await ref.read(meProvider.notifier).confirm();
    return ref.read(serverAnsweredProvider) &&
        ref.read(meProvider).value?.current?.memberId == memberId;
  }

  /// ترسل ما ينتظر بترتيب كتابته. ترجع true إذا وصل شيء منها
  Future<bool> send() async {
    if (_isSending) return false;
    _isSending = true;
    var isAnySent = false;
    try {
      for (final one in await future) {
        if (one.isForgotten) await drop(one.requestId);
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
    } on ApiFailure {
      // أُغلقت الخزنة في الطريق. ما أُرسل ولم يُحذف يعرفه السيرفر برقمه إذا عاد
      return isAnySent;
    } finally {
      _isSending = false;
    }
    return isAnySent;
  }

  Future<_Sent> _send(KeptShipment one) async {
    final me = ref.read(meProvider);
    if (!ref.read(serverAnsweredProvider)) return _Sent.noConnection;
    // لم نعرف بعد من دخل. ومن يدخل الآن ما زال الجواب القديم «لا أحد» ظاهراً حتى يصل الجديد
    if (me.isLoading || !me.hasValue) return _Sent.noConnection;
    if (me.value?.current?.memberId != one.memberId) return _toOwner(one, null);
    try {
      await ref.read(apiProvider).post('/merchant-app/shipments', one.shipment);
      return _Sent.done;
    } on ApiFailure catch (failure) {
      return switch (failure.status) {
        // وصلت صاحب الحساب حين كان كاتبها موقوفاً، وقرر فيها
        409 when failure.code == 'already_decided' => _Sent.done,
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
        'pass': one.pass,
        'writtenAt': one.writtenAt,
        'shipment': one.shipment,
      });
      return _Sent.done;
    } on ApiFailure catch (failure) {
      if (_isPassing(failure)) return _Sent.noConnection;
      // مر عليها شهر، فلا يقبلها أحد. ولا يبقى هاتف الزبون هنا
      if (failure.code == 'too_late') return _Sent.done;
      _waitForSignIn.add(one.requestId);
      _askAgain?.cancel();
      _askAgain = Timer(_askAgainAfter, _waitForSignIn.clear);
      if (why != null) await keep(one.refused(why));
      return _Sent.stays;
    }
  }

  Future<_Sent> _refused(KeptShipment one, ApiFailure failure) async {
    if (_isPassing(failure)) return _Sent.noConnection;
    await keep(one.refused(failure.fields.values.firstOrNull ?? failure.message));
    return _Sent.stays;
  }

  /// يزول وحده: لا اتصال، أو السيرفر مشغول، أو التطبيق ينتظر تحديثه
  static bool _isPassing(ApiFailure failure) =>
      failure.status == 0 ||
      failure.status == 426 ||
      failure.status == 429 ||
      failure.status >= 500;

  static Iterable<KeptShipment> _without(List<KeptShipment> all, String requestId) =>
      all.where((one) => one.requestId != requestId);

  Future<void> _write(List<KeptShipment> Function(List<KeptShipment> all) change) {
    final turn = _lastWrite.then((_) async {
      var all = await future;
      if (_locked.isNotEmpty) all = _joined(await _readKept(), all);
      final place = [_key, _besideKey].where((key) => !_locked.contains(key)).firstOrNull;
      if (place == null) throw _nowhere;
      all = change(all);
      await _storage.write(key: place, value: jsonEncode(all));
      if (place == _key && !_locked.contains(_besideKey)) await _storage.delete(key: _besideKey);
      state = AsyncData(all);
    });
    _lastWrite = turn.catchError((_) {});
    return turn;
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

/// ما كتبه غيره على هذا الهاتف ولم يُرسل، وعدده باسم كاتبه. لا يُرسل حتى يدخل صاحبه
final keptByOthersProvider = Provider<Map<String, int>>((ref) {
  final memberId = ref.watch(workplaceProvider);
  final counts = <String, int>{};
  for (final one in ref.watch(keptShipmentsProvider).value ?? const <KeptShipment>[]) {
    if (one.memberId == memberId) continue;
    counts.update(one.writerName, (count) => count + 1, ifAbsent: () => 1);
  }
  return counts;
});
