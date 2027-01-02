import 'dart:async';
import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// ما يبقى في الهاتف ليكتب طلباً وهو بلا إنترنت. لا مال فيه ولا زبائن.
/// ومعه أرقام إرسال الشكاوى التي لم نعرف هل وصلت، بلا كلامها
enum KeptList { areas, goods, fees, counts, complaints }

/// شيء محفوظ، ومتى وصل من السيرفر
class Kept<T> {
  const Kept(this.content, this.readAt);
  final T content;
  final DateTime readAt;

  /// «اليوم 9:40 ص»
  String get since => formatMoment(readAt.toIso8601String());
}

/// كل ما فيه لحساب واحد في مكان عمل واحد. ما لغيره، وما مر عليه شهر، وما لا يُقرأ يُحذف
/// ولا يُعرض. مشفر بمفتاح الهاتف كجلسة الدخول نفسها
class PhoneStore {
  static const _storage = FlutterSecureStorage();
  static const _account = 'kept_account';
  static String _keyOf(KeptList list) => 'kept_${list.name}';

  /// الطلب المكتوب بلا إنترنت لا يُقبل بعد هذه المدة، فلا حاجة لما يُكتب به بعدها
  static const _lasts = Duration(days: lateDays);

  /// لمن تُكتب القوائم الآن. جواب وصل متأخراً بعد خروجه لا يُكتب
  int? _memberId;

  /// متى عرفنا الحساب الذي فُتح منه التطبيق
  String? get openedFrom => _openedFrom;
  String? _openedFrom;

  /// الكتابة والقراءة بالدور، فلا يعود ما حُذف ولا يُقرأ ما يُستبدل
  Future<void> _last = Future.value();

  /// من كان هنا وما له، كما قاله السيرفر آخر مرة
  Future<Kept<MemberMe>?> account() => _inTurn(() async {
    final kept = await _read(_account, (json) => MemberMe.fromJson(json! as Json));
    _memberId = kept?.content.current?.memberId;
    _openedFrom = kept?.since;
    if (_memberId == null) await _deleteAll();
    return _memberId == null ? null : kept;
  });

  /// [me] كما وصل. من لا مكان له الآن لا يبقى له شيء، ومن تغيّر ما يراه تُقرأ قوائمه من جديد
  Future<void> keepAccount(Json? me) => _inTurn(() async {
    final now = me?['current'] as Json?;
    final before = await _read(_account, (json) => (json! as Json)['current'] as Json);
    if (now == null || before == null || _reach(before.content) != _reach(now)) await _deleteAll();
    _memberId = now?['memberId'] as int?;
    if (now != null) await _write(_account, me);
  });

  /// رمز الكاتب يتجدد مع كل قراءة، ولا يغيّر ما يراه
  static String _reach(Json now) => jsonEncode({...now}..remove('writerPass'));

  Future<void> forget() => _inTurn(() async {
    _memberId = null;
    await _deleteAll();
  });

  Future<Kept<T>?> read<T>(KeptList list, T Function(Object? json) parse) =>
      _inTurn(() => _read(_keyOf(list), parse, memberId: _memberId));

  /// [memberId] من سُئل السيرفر باسمه
  Future<void> keep(KeptList list, int? memberId, Object? content) => _inTurn(() async {
    if (memberId == null || memberId != _memberId) return;
    await _write(_keyOf(list), content);
  });

  Future<Kept<T>?> _read<T>(String key, T Function(Object? json) parse, {int? memberId}) async {
    try {
      final saved = await _storage.read(key: key);
      if (saved == null) return null;
      final json = jsonDecode(saved) as Json;
      final kept = Kept(parse(json['content']), DateTime.parse(json['readAt'] as String));
      final isHis = key == _account || memberId != null && json['memberId'] == memberId;
      if (isHis && DateTime.now().difference(kept.readAt) <= _lasts) return kept;
    } on Object {
      // كتبته نسخة أخرى، أو بدّل الهاتف مفتاحه. السيرفر عنده الأصل
    }
    await _delete(key);
    return null;
  }

  /// هاتف ممتلئ لا يمنع العمل: ما لم يُكتب يُقرأ من السيرفر
  Future<void> _write(String key, Object? content) async {
    try {
      await _storage.write(
        key: key,
        value: jsonEncode({
          'memberId': _memberId,
          'readAt': DateTime.now().toUtc().toIso8601String(),
          'content': content,
        }),
      );
    } on Exception {
      await _delete(key);
    }
  }

  Future<void> _deleteAll() async {
    for (final key in [_account, for (final list in KeptList.values) _keyOf(list)]) {
      await _delete(key);
    }
  }

  static Future<void> _delete(String key) async {
    try {
      await _storage.delete(key: key);
    } on Exception {
      // ما لا يُقرأ ولا يُحذف لا يُعرض، والكتابة التالية فوقه
    }
  }

  Future<T> _inTurn<T>(Future<T> Function() work) {
    final turn = _last.then((_) => work());
    _last = turn.then((_) {}, onError: (_) {});
    return turn;
  }
}

final phoneStoreProvider = Provider<PhoneStore>((_) => PhoneStore());
