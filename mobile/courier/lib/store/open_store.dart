import 'dart:convert';
import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';
import 'package:sqlite3/common.dart';

/// قاعدة الهاتف، ومفتاحها في مخزن النظام المشفر
QueryExecutor openPhoneStore() => LazyDatabase(() async {
  final (:name, :key) = await _nameAndKey(const FlutterSecureStorage());
  return driftDatabase(
    name: name,
    native: DriftNativeOptions(
      databaseDirectory: getApplicationSupportDirectory,
      setup: unlockWith(key),
    ),
    // نسخة المتصفح لاختبار الشاشات فقط، والمندوب يعمل من هاتفه
    web: DriftWebOptions(
      sqlite3Wasm: Uri.parse('sqlite3.wasm'),
      driftWorker: Uri.parse('drift_worker.js'),
    ),
  );
});

/// ضاع المفتاح: قاعدة جديدة باسم جديد، لأن القديمة لا تُفتح بغيره
Future<({String name, String key})> _nameAndKey(FlutterSecureStorage storage) async {
  const place = 'store';
  final saved = await storage.read(key: place);
  if (saved != null) {
    final {'name': String name, 'key': String key} = jsonDecode(saved) as Json;
    return (name: name, key: key);
  }
  final made = (name: 'courier-${_random(8)}', key: _random(32));
  await storage.write(key: place, value: jsonEncode({'name': made.name, 'key': made.key}));
  return made;
}

String _random(int bytes) {
  final random = Random.secure();
  return [for (var at = 0; at < bytes; at++) random.nextInt(256).toRadixString(16).padLeft(2, '0')]
      .join();
}

/// يرفض العمل إذا فُتحت نسخة SQLite لا تعرف التشفير، فلا تُكتب بيانات الزبائن مكشوفة
@visibleForTesting
void Function(CommonDatabase) unlockWith(String key) => (db) {
  if (db.select('pragma cipher').isEmpty) throw StateError('SQLite without encryption');
  db.execute("pragma key = '$key'");
};
