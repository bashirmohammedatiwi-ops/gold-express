import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// الجلسة كوكي يصدرها السيرفر. المتصفح يحفظها وحده، وعلى الهاتف تُحفظ في مخزن النظام المشفر
class SessionCookies {
  SessionCookies([this._storage = const FlutterSecureStorage()]);

  static const _key = 'session';
  final FlutterSecureStorage _storage;
  Map<String, String>? _values;

  Future<Map<String, String>> _read() async {
    final known = _values;
    if (known != null) return known;
    final saved = await _storage.read(key: _key);
    return _values ??= {
      if (saved != null)
        for (final MapEntry(:key, :value) in (jsonDecode(saved) as Map<String, dynamic>).entries)
          key: value as String,
    };
  }

  Future<Map<String, String>> headers() async {
    if (kIsWeb) return const {};
    final values = await _read();
    if (values.isEmpty) return const {};
    return {'cookie': values.entries.map((one) => '${one.key}=${one.value}').join('; ')};
  }

  /// ما وضعه السيرفر في الجواب. قيمة فارغة تعني أنه مسحها
  Future<void> keep(List<String> setCookies) async {
    if (kIsWeb || setCookies.isEmpty) return;
    final values = await _read();
    for (final line in setCookies) {
      final pair = line.split(';').first;
      final at = pair.indexOf('=');
      final (name, value) = (pair.substring(0, at).trim(), pair.substring(at + 1).trim());
      value.isEmpty ? values.remove(name) : values[name] = value;
    }
    await _storage.write(key: _key, value: jsonEncode(values));
  }
}
