import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart';

import 'phone_store.dart';

/// موافقة من التاجر سمع رمزها من الفرع وهو بلا إنترنت. تكفيه حتى تصله قائمة جديدة
@DataClassName('HeardApproval')
class Approvals extends Table {
  TextColumn get courierId => text()();
  TextColumn get number => text()();
  IntColumn get amount => integer()();

  /// ما يستلمه من الزبون مع النقد
  TextColumn get back => text().nullable()();
  TextColumn get code => text()();

  @override
  Set<Column> get primaryKey => {courierId, number};
}

extension ApprovalStore on PhoneStore {
  Future<void> hear(HeardApproval approval) => into(approvals).insertOnConflictUpdate(approval);

  Future<void> forgetApproval(HeardApproval approval) => delete(approvals).delete(approval);

  Stream<List<HeardApproval>> watchApprovals(String courierId) =>
      (select(approvals)..where((one) => one.courierId.equals(courierId))).watch();
}

/// ما يريده الزبون، كما يقرؤه المندوب للفرع
class Wish {
  const Wish({required this.kind, required this.amount, this.pieces = 0});
  final AmountKind kind;
  final int amount;
  final int pieces;
}

/// يحسبه السيرفر بالطريقة نفسها: approvalCode في offline-approval.ts
String approvalCode(String key, String number, Wish wish) {
  final text = [number, wish.kind.code, wish.amount, wish.pieces].join(':');
  final print = Hmac(sha256, utf8.encode(key)).convert(utf8.encode(text)).bytes;
  final drawn = ByteData.sublistView(Uint8List.fromList(print)).getUint32(0);
  final code = '$drawn';
  return code.substring(max(0, code.length - approvalCodeDigits)).padLeft(approvalCodeDigits, '0');
}
