// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'phone_store.dart';

// ignore_for_file: type=lint
class $AccountsTable extends Accounts with TableInfo<$AccountsTable, Account> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $AccountsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _contentMeta = const VerificationMeta('content');
  @override
  late final GeneratedColumn<String> content = GeneratedColumn<String>(
    'content',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [id, content];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'accounts';
  @override
  VerificationContext validateIntegrity(Insertable<Account> instance, {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('content')) {
      context.handle(_contentMeta, content.isAcceptableOrUnknown(data['content']!, _contentMeta));
    } else if (isInserting) {
      context.missing(_contentMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  Account map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Account(
      id: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}id'])!,
      content: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}content'],
      )!,
    );
  }

  @override
  $AccountsTable createAlias(String alias) {
    return $AccountsTable(attachedDatabase, alias);
  }
}

class Account extends DataClass implements Insertable<Account> {
  final String id;
  final String content;
  const Account({required this.id, required this.content});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['content'] = Variable<String>(content);
    return map;
  }

  AccountsCompanion toCompanion(bool nullToAbsent) {
    return AccountsCompanion(id: Value(id), content: Value(content));
  }

  factory Account.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Account(
      id: serializer.fromJson<String>(json['id']),
      content: serializer.fromJson<String>(json['content']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'content': serializer.toJson<String>(content),
    };
  }

  Account copyWith({String? id, String? content}) =>
      Account(id: id ?? this.id, content: content ?? this.content);
  Account copyWithCompanion(AccountsCompanion data) {
    return Account(
      id: data.id.present ? data.id.value : this.id,
      content: data.content.present ? data.content.value : this.content,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Account(')
          ..write('id: $id, ')
          ..write('content: $content')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(id, content);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Account && other.id == this.id && other.content == this.content);
}

class AccountsCompanion extends UpdateCompanion<Account> {
  final Value<String> id;
  final Value<String> content;
  final Value<int> rowid;
  const AccountsCompanion({
    this.id = const Value.absent(),
    this.content = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  AccountsCompanion.insert({
    required String id,
    required String content,
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       content = Value(content);
  static Insertable<Account> custom({
    Expression<String>? id,
    Expression<String>? content,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (content != null) 'content': content,
      if (rowid != null) 'rowid': rowid,
    });
  }

  AccountsCompanion copyWith({Value<String>? id, Value<String>? content, Value<int>? rowid}) {
    return AccountsCompanion(
      id: id ?? this.id,
      content: content ?? this.content,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (content.present) {
      map['content'] = Variable<String>(content.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('AccountsCompanion(')
          ..write('id: $id, ')
          ..write('content: $content, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $DaysTable extends Days with TableInfo<$DaysTable, Day> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $DaysTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _courierIdMeta = const VerificationMeta('courierId');
  @override
  late final GeneratedColumn<String> courierId = GeneratedColumn<String>(
    'courier_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _contentMeta = const VerificationMeta('content');
  @override
  late final GeneratedColumn<String> content = GeneratedColumn<String>(
    'content',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [courierId, content];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'days';
  @override
  VerificationContext validateIntegrity(Insertable<Day> instance, {bool isInserting = false}) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('courier_id')) {
      context.handle(
        _courierIdMeta,
        courierId.isAcceptableOrUnknown(data['courier_id']!, _courierIdMeta),
      );
    } else if (isInserting) {
      context.missing(_courierIdMeta);
    }
    if (data.containsKey('content')) {
      context.handle(_contentMeta, content.isAcceptableOrUnknown(data['content']!, _contentMeta));
    } else if (isInserting) {
      context.missing(_contentMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {courierId};
  @override
  Day map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return Day(
      courierId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}courier_id'],
      )!,
      content: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}content'],
      )!,
    );
  }

  @override
  $DaysTable createAlias(String alias) {
    return $DaysTable(attachedDatabase, alias);
  }
}

class Day extends DataClass implements Insertable<Day> {
  final String courierId;
  final String content;
  const Day({required this.courierId, required this.content});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['courier_id'] = Variable<String>(courierId);
    map['content'] = Variable<String>(content);
    return map;
  }

  DaysCompanion toCompanion(bool nullToAbsent) {
    return DaysCompanion(courierId: Value(courierId), content: Value(content));
  }

  factory Day.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return Day(
      courierId: serializer.fromJson<String>(json['courierId']),
      content: serializer.fromJson<String>(json['content']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'courierId': serializer.toJson<String>(courierId),
      'content': serializer.toJson<String>(content),
    };
  }

  Day copyWith({String? courierId, String? content}) =>
      Day(courierId: courierId ?? this.courierId, content: content ?? this.content);
  Day copyWithCompanion(DaysCompanion data) {
    return Day(
      courierId: data.courierId.present ? data.courierId.value : this.courierId,
      content: data.content.present ? data.content.value : this.content,
    );
  }

  @override
  String toString() {
    return (StringBuffer('Day(')
          ..write('courierId: $courierId, ')
          ..write('content: $content')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(courierId, content);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is Day && other.courierId == this.courierId && other.content == this.content);
}

class DaysCompanion extends UpdateCompanion<Day> {
  final Value<String> courierId;
  final Value<String> content;
  final Value<int> rowid;
  const DaysCompanion({
    this.courierId = const Value.absent(),
    this.content = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  DaysCompanion.insert({
    required String courierId,
    required String content,
    this.rowid = const Value.absent(),
  }) : courierId = Value(courierId),
       content = Value(content);
  static Insertable<Day> custom({
    Expression<String>? courierId,
    Expression<String>? content,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (courierId != null) 'courier_id': courierId,
      if (content != null) 'content': content,
      if (rowid != null) 'rowid': rowid,
    });
  }

  DaysCompanion copyWith({Value<String>? courierId, Value<String>? content, Value<int>? rowid}) {
    return DaysCompanion(
      courierId: courierId ?? this.courierId,
      content: content ?? this.content,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (courierId.present) {
      map['courier_id'] = Variable<String>(courierId.value);
    }
    if (content.present) {
      map['content'] = Variable<String>(content.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('DaysCompanion(')
          ..write('courierId: $courierId, ')
          ..write('content: $content, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ResultsTable extends Results with TableInfo<$ResultsTable, RecordedResult> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ResultsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<int> id = GeneratedColumn<int>(
    'id',
    aliasedName,
    false,
    hasAutoIncrement: true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways('PRIMARY KEY AUTOINCREMENT'),
  );
  static const VerificationMeta _requestIdMeta = const VerificationMeta('requestId');
  @override
  late final GeneratedColumn<String> requestId = GeneratedColumn<String>(
    'request_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
    defaultConstraints: GeneratedColumn.constraintIsAlways('UNIQUE'),
  );
  static const VerificationMeta _courierIdMeta = const VerificationMeta('courierId');
  @override
  late final GeneratedColumn<String> courierId = GeneratedColumn<String>(
    'courier_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _numberMeta = const VerificationMeta('number');
  @override
  late final GeneratedColumn<String> number = GeneratedColumn<String>(
    'number',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _recipientNameMeta = const VerificationMeta('recipientName');
  @override
  late final GeneratedColumn<String> recipientName = GeneratedColumn<String>(
    'recipient_name',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  late final GeneratedColumnWithTypeConverter<CourierResult, String> result =
      GeneratedColumn<String>(
        'result',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: true,
      ).withConverter<CourierResult>($ResultsTable.$converterresult);
  static const VerificationMeta _atMeta = const VerificationMeta('at');
  @override
  late final GeneratedColumn<DateTime> at = GeneratedColumn<DateTime>(
    'at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _knownAtMeta = const VerificationMeta('knownAt');
  @override
  late final GeneratedColumn<String> knownAt = GeneratedColumn<String>(
    'known_at',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _collectedMeta = const VerificationMeta('collected');
  @override
  late final GeneratedColumn<int> collected = GeneratedColumn<int>(
    'collected',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _approvalCodeMeta = const VerificationMeta('approvalCode');
  @override
  late final GeneratedColumn<String> approvalCode = GeneratedColumn<String>(
    'approval_code',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  late final GeneratedColumnWithTypeConverter<FailureReason?, String> reason =
      GeneratedColumn<String>(
        'reason',
        aliasedName,
        true,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
      ).withConverter<FailureReason?>($ResultsTable.$converterreasonn);
  static const VerificationMeta _reasonIdMeta = const VerificationMeta('reasonId');
  @override
  late final GeneratedColumn<int> reasonId = GeneratedColumn<int>(
    'reason_id',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _reasonTextMeta = const VerificationMeta('reasonText');
  @override
  late final GeneratedColumn<String> reasonText = GeneratedColumn<String>(
    'reason_text',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _feePaidMeta = const VerificationMeta('feePaid');
  @override
  late final GeneratedColumn<int> feePaid = GeneratedColumn<int>(
    'fee_paid',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _postponedToMeta = const VerificationMeta('postponedTo');
  @override
  late final GeneratedColumn<String> postponedTo = GeneratedColumn<String>(
    'postponed_to',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _noteMeta = const VerificationMeta('note');
  @override
  late final GeneratedColumn<String> note = GeneratedColumn<String>(
    'note',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _latMeta = const VerificationMeta('lat');
  @override
  late final GeneratedColumn<double> lat = GeneratedColumn<double>(
    'lat',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _lngMeta = const VerificationMeta('lng');
  @override
  late final GeneratedColumn<double> lng = GeneratedColumn<double>(
    'lng',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  @override
  late final GeneratedColumnWithTypeConverter<ResultOutcome?, String> outcome =
      GeneratedColumn<String>(
        'outcome',
        aliasedName,
        true,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
      ).withConverter<ResultOutcome?>($ResultsTable.$converteroutcomen);
  static const VerificationMeta _messageMeta = const VerificationMeta('message');
  @override
  late final GeneratedColumn<String> message = GeneratedColumn<String>(
    'message',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    requestId,
    courierId,
    number,
    recipientName,
    result,
    at,
    knownAt,
    collected,
    approvalCode,
    reason,
    reasonId,
    reasonText,
    feePaid,
    postponedTo,
    note,
    lat,
    lng,
    outcome,
    message,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'results';
  @override
  VerificationContext validateIntegrity(
    Insertable<RecordedResult> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    }
    if (data.containsKey('request_id')) {
      context.handle(
        _requestIdMeta,
        requestId.isAcceptableOrUnknown(data['request_id']!, _requestIdMeta),
      );
    } else if (isInserting) {
      context.missing(_requestIdMeta);
    }
    if (data.containsKey('courier_id')) {
      context.handle(
        _courierIdMeta,
        courierId.isAcceptableOrUnknown(data['courier_id']!, _courierIdMeta),
      );
    } else if (isInserting) {
      context.missing(_courierIdMeta);
    }
    if (data.containsKey('number')) {
      context.handle(_numberMeta, number.isAcceptableOrUnknown(data['number']!, _numberMeta));
    } else if (isInserting) {
      context.missing(_numberMeta);
    }
    if (data.containsKey('recipient_name')) {
      context.handle(
        _recipientNameMeta,
        recipientName.isAcceptableOrUnknown(data['recipient_name']!, _recipientNameMeta),
      );
    }
    if (data.containsKey('at')) {
      context.handle(_atMeta, at.isAcceptableOrUnknown(data['at']!, _atMeta));
    } else if (isInserting) {
      context.missing(_atMeta);
    }
    if (data.containsKey('known_at')) {
      context.handle(_knownAtMeta, knownAt.isAcceptableOrUnknown(data['known_at']!, _knownAtMeta));
    } else if (isInserting) {
      context.missing(_knownAtMeta);
    }
    if (data.containsKey('collected')) {
      context.handle(
        _collectedMeta,
        collected.isAcceptableOrUnknown(data['collected']!, _collectedMeta),
      );
    }
    if (data.containsKey('approval_code')) {
      context.handle(
        _approvalCodeMeta,
        approvalCode.isAcceptableOrUnknown(data['approval_code']!, _approvalCodeMeta),
      );
    }
    if (data.containsKey('reason_id')) {
      context.handle(
        _reasonIdMeta,
        reasonId.isAcceptableOrUnknown(data['reason_id']!, _reasonIdMeta),
      );
    }
    if (data.containsKey('reason_text')) {
      context.handle(
        _reasonTextMeta,
        reasonText.isAcceptableOrUnknown(data['reason_text']!, _reasonTextMeta),
      );
    }
    if (data.containsKey('fee_paid')) {
      context.handle(_feePaidMeta, feePaid.isAcceptableOrUnknown(data['fee_paid']!, _feePaidMeta));
    }
    if (data.containsKey('postponed_to')) {
      context.handle(
        _postponedToMeta,
        postponedTo.isAcceptableOrUnknown(data['postponed_to']!, _postponedToMeta),
      );
    }
    if (data.containsKey('note')) {
      context.handle(_noteMeta, note.isAcceptableOrUnknown(data['note']!, _noteMeta));
    }
    if (data.containsKey('lat')) {
      context.handle(_latMeta, lat.isAcceptableOrUnknown(data['lat']!, _latMeta));
    }
    if (data.containsKey('lng')) {
      context.handle(_lngMeta, lng.isAcceptableOrUnknown(data['lng']!, _lngMeta));
    }
    if (data.containsKey('message')) {
      context.handle(_messageMeta, message.isAcceptableOrUnknown(data['message']!, _messageMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  RecordedResult map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return RecordedResult(
      id: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}id'])!,
      requestId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}request_id'],
      )!,
      courierId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}courier_id'],
      )!,
      number: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}number'],
      )!,
      recipientName: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}recipient_name'],
      ),
      result: $ResultsTable.$converterresult.fromSql(
        attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}result'])!,
      ),
      at: attachedDatabase.typeMapping.read(DriftSqlType.dateTime, data['${effectivePrefix}at'])!,
      knownAt: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}known_at'],
      )!,
      collected: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}collected'],
      ),
      approvalCode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}approval_code'],
      ),
      reason: $ResultsTable.$converterreasonn.fromSql(
        attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}reason']),
      ),
      reasonId: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}reason_id'],
      ),
      reasonText: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}reason_text'],
      ),
      feePaid: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}fee_paid'],
      ),
      postponedTo: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}postponed_to'],
      ),
      note: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}note']),
      lat: attachedDatabase.typeMapping.read(DriftSqlType.double, data['${effectivePrefix}lat']),
      lng: attachedDatabase.typeMapping.read(DriftSqlType.double, data['${effectivePrefix}lng']),
      outcome: $ResultsTable.$converteroutcomen.fromSql(
        attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}outcome']),
      ),
      message: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}message'],
      ),
    );
  }

  @override
  $ResultsTable createAlias(String alias) {
    return $ResultsTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<CourierResult, String, String> $converterresult =
      const EnumNameConverter<CourierResult>(CourierResult.values);
  static JsonTypeConverter2<FailureReason, String, String> $converterreason =
      const EnumNameConverter<FailureReason>(FailureReason.values);
  static JsonTypeConverter2<FailureReason?, String?, String?> $converterreasonn =
      JsonTypeConverter2.asNullable($converterreason);
  static JsonTypeConverter2<ResultOutcome, String, String> $converteroutcome =
      const EnumNameConverter<ResultOutcome>(ResultOutcome.values);
  static JsonTypeConverter2<ResultOutcome?, String?, String?> $converteroutcomen =
      JsonTypeConverter2.asNullable($converteroutcome);
}

class RecordedResult extends DataClass implements Insertable<RecordedResult> {
  final int id;
  final String requestId;
  final String courierId;
  final String number;
  final String? recipientName;
  final CourierResult result;
  final DateTime at;

  /// ساعة القائمة التي كان يراها
  final String knownAt;
  final int? collected;

  /// الرمز الذي سمعه إذا قبض ما وافق عليه التاجر وهو بلا إنترنت
  final String? approvalCode;
  final FailureReason? reason;

  /// ما اختاره من أسباب الإدارة، ونصه كما قرأه. أُضيفا في النسخة الثانية
  final int? reasonId;
  final String? reasonText;

  /// ما دفعه من أجرة التوصيل من رفضها
  final int? feePaid;
  final String? postponedTo;
  final String? note;

  /// أين كان عندما سجلها. يلحقها بلحظات، وقد لا يُعرف
  final double? lat;
  final double? lng;

  /// جواب السيرفر، أو null إذا لم تصله بعد
  final ResultOutcome? outcome;
  final String? message;
  const RecordedResult({
    required this.id,
    required this.requestId,
    required this.courierId,
    required this.number,
    this.recipientName,
    required this.result,
    required this.at,
    required this.knownAt,
    this.collected,
    this.approvalCode,
    this.reason,
    this.reasonId,
    this.reasonText,
    this.feePaid,
    this.postponedTo,
    this.note,
    this.lat,
    this.lng,
    this.outcome,
    this.message,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<int>(id);
    map['request_id'] = Variable<String>(requestId);
    map['courier_id'] = Variable<String>(courierId);
    map['number'] = Variable<String>(number);
    if (!nullToAbsent || recipientName != null) {
      map['recipient_name'] = Variable<String>(recipientName);
    }
    {
      map['result'] = Variable<String>($ResultsTable.$converterresult.toSql(result));
    }
    map['at'] = Variable<DateTime>(at);
    map['known_at'] = Variable<String>(knownAt);
    if (!nullToAbsent || collected != null) {
      map['collected'] = Variable<int>(collected);
    }
    if (!nullToAbsent || approvalCode != null) {
      map['approval_code'] = Variable<String>(approvalCode);
    }
    if (!nullToAbsent || reason != null) {
      map['reason'] = Variable<String>($ResultsTable.$converterreasonn.toSql(reason));
    }
    if (!nullToAbsent || reasonId != null) {
      map['reason_id'] = Variable<int>(reasonId);
    }
    if (!nullToAbsent || reasonText != null) {
      map['reason_text'] = Variable<String>(reasonText);
    }
    if (!nullToAbsent || feePaid != null) {
      map['fee_paid'] = Variable<int>(feePaid);
    }
    if (!nullToAbsent || postponedTo != null) {
      map['postponed_to'] = Variable<String>(postponedTo);
    }
    if (!nullToAbsent || note != null) {
      map['note'] = Variable<String>(note);
    }
    if (!nullToAbsent || lat != null) {
      map['lat'] = Variable<double>(lat);
    }
    if (!nullToAbsent || lng != null) {
      map['lng'] = Variable<double>(lng);
    }
    if (!nullToAbsent || outcome != null) {
      map['outcome'] = Variable<String>($ResultsTable.$converteroutcomen.toSql(outcome));
    }
    if (!nullToAbsent || message != null) {
      map['message'] = Variable<String>(message);
    }
    return map;
  }

  ResultsCompanion toCompanion(bool nullToAbsent) {
    return ResultsCompanion(
      id: Value(id),
      requestId: Value(requestId),
      courierId: Value(courierId),
      number: Value(number),
      recipientName: recipientName == null && nullToAbsent
          ? const Value.absent()
          : Value(recipientName),
      result: Value(result),
      at: Value(at),
      knownAt: Value(knownAt),
      collected: collected == null && nullToAbsent ? const Value.absent() : Value(collected),
      approvalCode: approvalCode == null && nullToAbsent
          ? const Value.absent()
          : Value(approvalCode),
      reason: reason == null && nullToAbsent ? const Value.absent() : Value(reason),
      reasonId: reasonId == null && nullToAbsent ? const Value.absent() : Value(reasonId),
      reasonText: reasonText == null && nullToAbsent ? const Value.absent() : Value(reasonText),
      feePaid: feePaid == null && nullToAbsent ? const Value.absent() : Value(feePaid),
      postponedTo: postponedTo == null && nullToAbsent ? const Value.absent() : Value(postponedTo),
      note: note == null && nullToAbsent ? const Value.absent() : Value(note),
      lat: lat == null && nullToAbsent ? const Value.absent() : Value(lat),
      lng: lng == null && nullToAbsent ? const Value.absent() : Value(lng),
      outcome: outcome == null && nullToAbsent ? const Value.absent() : Value(outcome),
      message: message == null && nullToAbsent ? const Value.absent() : Value(message),
    );
  }

  factory RecordedResult.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return RecordedResult(
      id: serializer.fromJson<int>(json['id']),
      requestId: serializer.fromJson<String>(json['requestId']),
      courierId: serializer.fromJson<String>(json['courierId']),
      number: serializer.fromJson<String>(json['number']),
      recipientName: serializer.fromJson<String?>(json['recipientName']),
      result: $ResultsTable.$converterresult.fromJson(serializer.fromJson<String>(json['result'])),
      at: serializer.fromJson<DateTime>(json['at']),
      knownAt: serializer.fromJson<String>(json['knownAt']),
      collected: serializer.fromJson<int?>(json['collected']),
      approvalCode: serializer.fromJson<String?>(json['approvalCode']),
      reason: $ResultsTable.$converterreasonn.fromJson(
        serializer.fromJson<String?>(json['reason']),
      ),
      reasonId: serializer.fromJson<int?>(json['reasonId']),
      reasonText: serializer.fromJson<String?>(json['reasonText']),
      feePaid: serializer.fromJson<int?>(json['feePaid']),
      postponedTo: serializer.fromJson<String?>(json['postponedTo']),
      note: serializer.fromJson<String?>(json['note']),
      lat: serializer.fromJson<double?>(json['lat']),
      lng: serializer.fromJson<double?>(json['lng']),
      outcome: $ResultsTable.$converteroutcomen.fromJson(
        serializer.fromJson<String?>(json['outcome']),
      ),
      message: serializer.fromJson<String?>(json['message']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<int>(id),
      'requestId': serializer.toJson<String>(requestId),
      'courierId': serializer.toJson<String>(courierId),
      'number': serializer.toJson<String>(number),
      'recipientName': serializer.toJson<String?>(recipientName),
      'result': serializer.toJson<String>($ResultsTable.$converterresult.toJson(result)),
      'at': serializer.toJson<DateTime>(at),
      'knownAt': serializer.toJson<String>(knownAt),
      'collected': serializer.toJson<int?>(collected),
      'approvalCode': serializer.toJson<String?>(approvalCode),
      'reason': serializer.toJson<String?>($ResultsTable.$converterreasonn.toJson(reason)),
      'reasonId': serializer.toJson<int?>(reasonId),
      'reasonText': serializer.toJson<String?>(reasonText),
      'feePaid': serializer.toJson<int?>(feePaid),
      'postponedTo': serializer.toJson<String?>(postponedTo),
      'note': serializer.toJson<String?>(note),
      'lat': serializer.toJson<double?>(lat),
      'lng': serializer.toJson<double?>(lng),
      'outcome': serializer.toJson<String?>($ResultsTable.$converteroutcomen.toJson(outcome)),
      'message': serializer.toJson<String?>(message),
    };
  }

  RecordedResult copyWith({
    int? id,
    String? requestId,
    String? courierId,
    String? number,
    Value<String?> recipientName = const Value.absent(),
    CourierResult? result,
    DateTime? at,
    String? knownAt,
    Value<int?> collected = const Value.absent(),
    Value<String?> approvalCode = const Value.absent(),
    Value<FailureReason?> reason = const Value.absent(),
    Value<int?> reasonId = const Value.absent(),
    Value<String?> reasonText = const Value.absent(),
    Value<int?> feePaid = const Value.absent(),
    Value<String?> postponedTo = const Value.absent(),
    Value<String?> note = const Value.absent(),
    Value<double?> lat = const Value.absent(),
    Value<double?> lng = const Value.absent(),
    Value<ResultOutcome?> outcome = const Value.absent(),
    Value<String?> message = const Value.absent(),
  }) => RecordedResult(
    id: id ?? this.id,
    requestId: requestId ?? this.requestId,
    courierId: courierId ?? this.courierId,
    number: number ?? this.number,
    recipientName: recipientName.present ? recipientName.value : this.recipientName,
    result: result ?? this.result,
    at: at ?? this.at,
    knownAt: knownAt ?? this.knownAt,
    collected: collected.present ? collected.value : this.collected,
    approvalCode: approvalCode.present ? approvalCode.value : this.approvalCode,
    reason: reason.present ? reason.value : this.reason,
    reasonId: reasonId.present ? reasonId.value : this.reasonId,
    reasonText: reasonText.present ? reasonText.value : this.reasonText,
    feePaid: feePaid.present ? feePaid.value : this.feePaid,
    postponedTo: postponedTo.present ? postponedTo.value : this.postponedTo,
    note: note.present ? note.value : this.note,
    lat: lat.present ? lat.value : this.lat,
    lng: lng.present ? lng.value : this.lng,
    outcome: outcome.present ? outcome.value : this.outcome,
    message: message.present ? message.value : this.message,
  );
  RecordedResult copyWithCompanion(ResultsCompanion data) {
    return RecordedResult(
      id: data.id.present ? data.id.value : this.id,
      requestId: data.requestId.present ? data.requestId.value : this.requestId,
      courierId: data.courierId.present ? data.courierId.value : this.courierId,
      number: data.number.present ? data.number.value : this.number,
      recipientName: data.recipientName.present ? data.recipientName.value : this.recipientName,
      result: data.result.present ? data.result.value : this.result,
      at: data.at.present ? data.at.value : this.at,
      knownAt: data.knownAt.present ? data.knownAt.value : this.knownAt,
      collected: data.collected.present ? data.collected.value : this.collected,
      approvalCode: data.approvalCode.present ? data.approvalCode.value : this.approvalCode,
      reason: data.reason.present ? data.reason.value : this.reason,
      reasonId: data.reasonId.present ? data.reasonId.value : this.reasonId,
      reasonText: data.reasonText.present ? data.reasonText.value : this.reasonText,
      feePaid: data.feePaid.present ? data.feePaid.value : this.feePaid,
      postponedTo: data.postponedTo.present ? data.postponedTo.value : this.postponedTo,
      note: data.note.present ? data.note.value : this.note,
      lat: data.lat.present ? data.lat.value : this.lat,
      lng: data.lng.present ? data.lng.value : this.lng,
      outcome: data.outcome.present ? data.outcome.value : this.outcome,
      message: data.message.present ? data.message.value : this.message,
    );
  }

  @override
  String toString() {
    return (StringBuffer('RecordedResult(')
          ..write('id: $id, ')
          ..write('requestId: $requestId, ')
          ..write('courierId: $courierId, ')
          ..write('number: $number, ')
          ..write('recipientName: $recipientName, ')
          ..write('result: $result, ')
          ..write('at: $at, ')
          ..write('knownAt: $knownAt, ')
          ..write('collected: $collected, ')
          ..write('approvalCode: $approvalCode, ')
          ..write('reason: $reason, ')
          ..write('reasonId: $reasonId, ')
          ..write('reasonText: $reasonText, ')
          ..write('feePaid: $feePaid, ')
          ..write('postponedTo: $postponedTo, ')
          ..write('note: $note, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('outcome: $outcome, ')
          ..write('message: $message')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    requestId,
    courierId,
    number,
    recipientName,
    result,
    at,
    knownAt,
    collected,
    approvalCode,
    reason,
    reasonId,
    reasonText,
    feePaid,
    postponedTo,
    note,
    lat,
    lng,
    outcome,
    message,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is RecordedResult &&
          other.id == this.id &&
          other.requestId == this.requestId &&
          other.courierId == this.courierId &&
          other.number == this.number &&
          other.recipientName == this.recipientName &&
          other.result == this.result &&
          other.at == this.at &&
          other.knownAt == this.knownAt &&
          other.collected == this.collected &&
          other.approvalCode == this.approvalCode &&
          other.reason == this.reason &&
          other.reasonId == this.reasonId &&
          other.reasonText == this.reasonText &&
          other.feePaid == this.feePaid &&
          other.postponedTo == this.postponedTo &&
          other.note == this.note &&
          other.lat == this.lat &&
          other.lng == this.lng &&
          other.outcome == this.outcome &&
          other.message == this.message);
}

class ResultsCompanion extends UpdateCompanion<RecordedResult> {
  final Value<int> id;
  final Value<String> requestId;
  final Value<String> courierId;
  final Value<String> number;
  final Value<String?> recipientName;
  final Value<CourierResult> result;
  final Value<DateTime> at;
  final Value<String> knownAt;
  final Value<int?> collected;
  final Value<String?> approvalCode;
  final Value<FailureReason?> reason;
  final Value<int?> reasonId;
  final Value<String?> reasonText;
  final Value<int?> feePaid;
  final Value<String?> postponedTo;
  final Value<String?> note;
  final Value<double?> lat;
  final Value<double?> lng;
  final Value<ResultOutcome?> outcome;
  final Value<String?> message;
  const ResultsCompanion({
    this.id = const Value.absent(),
    this.requestId = const Value.absent(),
    this.courierId = const Value.absent(),
    this.number = const Value.absent(),
    this.recipientName = const Value.absent(),
    this.result = const Value.absent(),
    this.at = const Value.absent(),
    this.knownAt = const Value.absent(),
    this.collected = const Value.absent(),
    this.approvalCode = const Value.absent(),
    this.reason = const Value.absent(),
    this.reasonId = const Value.absent(),
    this.reasonText = const Value.absent(),
    this.feePaid = const Value.absent(),
    this.postponedTo = const Value.absent(),
    this.note = const Value.absent(),
    this.lat = const Value.absent(),
    this.lng = const Value.absent(),
    this.outcome = const Value.absent(),
    this.message = const Value.absent(),
  });
  ResultsCompanion.insert({
    this.id = const Value.absent(),
    required String requestId,
    required String courierId,
    required String number,
    this.recipientName = const Value.absent(),
    required CourierResult result,
    required DateTime at,
    required String knownAt,
    this.collected = const Value.absent(),
    this.approvalCode = const Value.absent(),
    this.reason = const Value.absent(),
    this.reasonId = const Value.absent(),
    this.reasonText = const Value.absent(),
    this.feePaid = const Value.absent(),
    this.postponedTo = const Value.absent(),
    this.note = const Value.absent(),
    this.lat = const Value.absent(),
    this.lng = const Value.absent(),
    this.outcome = const Value.absent(),
    this.message = const Value.absent(),
  }) : requestId = Value(requestId),
       courierId = Value(courierId),
       number = Value(number),
       result = Value(result),
       at = Value(at),
       knownAt = Value(knownAt);
  static Insertable<RecordedResult> custom({
    Expression<int>? id,
    Expression<String>? requestId,
    Expression<String>? courierId,
    Expression<String>? number,
    Expression<String>? recipientName,
    Expression<String>? result,
    Expression<DateTime>? at,
    Expression<String>? knownAt,
    Expression<int>? collected,
    Expression<String>? approvalCode,
    Expression<String>? reason,
    Expression<int>? reasonId,
    Expression<String>? reasonText,
    Expression<int>? feePaid,
    Expression<String>? postponedTo,
    Expression<String>? note,
    Expression<double>? lat,
    Expression<double>? lng,
    Expression<String>? outcome,
    Expression<String>? message,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (requestId != null) 'request_id': requestId,
      if (courierId != null) 'courier_id': courierId,
      if (number != null) 'number': number,
      if (recipientName != null) 'recipient_name': recipientName,
      if (result != null) 'result': result,
      if (at != null) 'at': at,
      if (knownAt != null) 'known_at': knownAt,
      if (collected != null) 'collected': collected,
      if (approvalCode != null) 'approval_code': approvalCode,
      if (reason != null) 'reason': reason,
      if (reasonId != null) 'reason_id': reasonId,
      if (reasonText != null) 'reason_text': reasonText,
      if (feePaid != null) 'fee_paid': feePaid,
      if (postponedTo != null) 'postponed_to': postponedTo,
      if (note != null) 'note': note,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
      if (outcome != null) 'outcome': outcome,
      if (message != null) 'message': message,
    });
  }

  ResultsCompanion copyWith({
    Value<int>? id,
    Value<String>? requestId,
    Value<String>? courierId,
    Value<String>? number,
    Value<String?>? recipientName,
    Value<CourierResult>? result,
    Value<DateTime>? at,
    Value<String>? knownAt,
    Value<int?>? collected,
    Value<String?>? approvalCode,
    Value<FailureReason?>? reason,
    Value<int?>? reasonId,
    Value<String?>? reasonText,
    Value<int?>? feePaid,
    Value<String?>? postponedTo,
    Value<String?>? note,
    Value<double?>? lat,
    Value<double?>? lng,
    Value<ResultOutcome?>? outcome,
    Value<String?>? message,
  }) {
    return ResultsCompanion(
      id: id ?? this.id,
      requestId: requestId ?? this.requestId,
      courierId: courierId ?? this.courierId,
      number: number ?? this.number,
      recipientName: recipientName ?? this.recipientName,
      result: result ?? this.result,
      at: at ?? this.at,
      knownAt: knownAt ?? this.knownAt,
      collected: collected ?? this.collected,
      approvalCode: approvalCode ?? this.approvalCode,
      reason: reason ?? this.reason,
      reasonId: reasonId ?? this.reasonId,
      reasonText: reasonText ?? this.reasonText,
      feePaid: feePaid ?? this.feePaid,
      postponedTo: postponedTo ?? this.postponedTo,
      note: note ?? this.note,
      lat: lat ?? this.lat,
      lng: lng ?? this.lng,
      outcome: outcome ?? this.outcome,
      message: message ?? this.message,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<int>(id.value);
    }
    if (requestId.present) {
      map['request_id'] = Variable<String>(requestId.value);
    }
    if (courierId.present) {
      map['courier_id'] = Variable<String>(courierId.value);
    }
    if (number.present) {
      map['number'] = Variable<String>(number.value);
    }
    if (recipientName.present) {
      map['recipient_name'] = Variable<String>(recipientName.value);
    }
    if (result.present) {
      map['result'] = Variable<String>($ResultsTable.$converterresult.toSql(result.value));
    }
    if (at.present) {
      map['at'] = Variable<DateTime>(at.value);
    }
    if (knownAt.present) {
      map['known_at'] = Variable<String>(knownAt.value);
    }
    if (collected.present) {
      map['collected'] = Variable<int>(collected.value);
    }
    if (approvalCode.present) {
      map['approval_code'] = Variable<String>(approvalCode.value);
    }
    if (reason.present) {
      map['reason'] = Variable<String>($ResultsTable.$converterreasonn.toSql(reason.value));
    }
    if (reasonId.present) {
      map['reason_id'] = Variable<int>(reasonId.value);
    }
    if (reasonText.present) {
      map['reason_text'] = Variable<String>(reasonText.value);
    }
    if (feePaid.present) {
      map['fee_paid'] = Variable<int>(feePaid.value);
    }
    if (postponedTo.present) {
      map['postponed_to'] = Variable<String>(postponedTo.value);
    }
    if (note.present) {
      map['note'] = Variable<String>(note.value);
    }
    if (lat.present) {
      map['lat'] = Variable<double>(lat.value);
    }
    if (lng.present) {
      map['lng'] = Variable<double>(lng.value);
    }
    if (outcome.present) {
      map['outcome'] = Variable<String>($ResultsTable.$converteroutcomen.toSql(outcome.value));
    }
    if (message.present) {
      map['message'] = Variable<String>(message.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ResultsCompanion(')
          ..write('id: $id, ')
          ..write('requestId: $requestId, ')
          ..write('courierId: $courierId, ')
          ..write('number: $number, ')
          ..write('recipientName: $recipientName, ')
          ..write('result: $result, ')
          ..write('at: $at, ')
          ..write('knownAt: $knownAt, ')
          ..write('collected: $collected, ')
          ..write('approvalCode: $approvalCode, ')
          ..write('reason: $reason, ')
          ..write('reasonId: $reasonId, ')
          ..write('reasonText: $reasonText, ')
          ..write('feePaid: $feePaid, ')
          ..write('postponedTo: $postponedTo, ')
          ..write('note: $note, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('outcome: $outcome, ')
          ..write('message: $message')
          ..write(')'))
        .toString();
  }
}

class $PhotosTable extends Photos with TableInfo<$PhotosTable, KeptPhoto> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PhotosTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _idMeta = const VerificationMeta('id');
  @override
  late final GeneratedColumn<String> id = GeneratedColumn<String>(
    'id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _courierIdMeta = const VerificationMeta('courierId');
  @override
  late final GeneratedColumn<String> courierId = GeneratedColumn<String>(
    'courier_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _numberMeta = const VerificationMeta('number');
  @override
  late final GeneratedColumn<String> number = GeneratedColumn<String>(
    'number',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _requestIdMeta = const VerificationMeta('requestId');
  @override
  late final GeneratedColumn<String> requestId = GeneratedColumn<String>(
    'request_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _contentMeta = const VerificationMeta('content');
  @override
  late final GeneratedColumn<Uint8List> content = GeneratedColumn<Uint8List>(
    'content',
    aliasedName,
    false,
    type: DriftSqlType.blob,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _takenAtMeta = const VerificationMeta('takenAt');
  @override
  late final GeneratedColumn<DateTime> takenAt = GeneratedColumn<DateTime>(
    'taken_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _isDueMeta = const VerificationMeta('isDue');
  @override
  late final GeneratedColumn<bool> isDue = GeneratedColumn<bool>(
    'is_due',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways('CHECK ("is_due" IN (0, 1))'),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _refusalMeta = const VerificationMeta('refusal');
  @override
  late final GeneratedColumn<String> refusal = GeneratedColumn<String>(
    'refusal',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    id,
    courierId,
    number,
    requestId,
    content,
    takenAt,
    isDue,
    refusal,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'photos';
  @override
  VerificationContext validateIntegrity(
    Insertable<KeptPhoto> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('id')) {
      context.handle(_idMeta, id.isAcceptableOrUnknown(data['id']!, _idMeta));
    } else if (isInserting) {
      context.missing(_idMeta);
    }
    if (data.containsKey('courier_id')) {
      context.handle(
        _courierIdMeta,
        courierId.isAcceptableOrUnknown(data['courier_id']!, _courierIdMeta),
      );
    } else if (isInserting) {
      context.missing(_courierIdMeta);
    }
    if (data.containsKey('number')) {
      context.handle(_numberMeta, number.isAcceptableOrUnknown(data['number']!, _numberMeta));
    } else if (isInserting) {
      context.missing(_numberMeta);
    }
    if (data.containsKey('request_id')) {
      context.handle(
        _requestIdMeta,
        requestId.isAcceptableOrUnknown(data['request_id']!, _requestIdMeta),
      );
    } else if (isInserting) {
      context.missing(_requestIdMeta);
    }
    if (data.containsKey('content')) {
      context.handle(_contentMeta, content.isAcceptableOrUnknown(data['content']!, _contentMeta));
    } else if (isInserting) {
      context.missing(_contentMeta);
    }
    if (data.containsKey('taken_at')) {
      context.handle(_takenAtMeta, takenAt.isAcceptableOrUnknown(data['taken_at']!, _takenAtMeta));
    } else if (isInserting) {
      context.missing(_takenAtMeta);
    }
    if (data.containsKey('is_due')) {
      context.handle(_isDueMeta, isDue.isAcceptableOrUnknown(data['is_due']!, _isDueMeta));
    }
    if (data.containsKey('refusal')) {
      context.handle(_refusalMeta, refusal.isAcceptableOrUnknown(data['refusal']!, _refusalMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {id};
  @override
  KeptPhoto map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return KeptPhoto(
      id: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}id'])!,
      courierId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}courier_id'],
      )!,
      number: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}number'],
      )!,
      requestId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}request_id'],
      )!,
      content: attachedDatabase.typeMapping.read(
        DriftSqlType.blob,
        data['${effectivePrefix}content'],
      )!,
      takenAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}taken_at'],
      )!,
      isDue: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}is_due'],
      )!,
      refusal: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}refusal'],
      ),
    );
  }

  @override
  $PhotosTable createAlias(String alias) {
    return $PhotosTable(attachedDatabase, alias);
  }
}

class KeptPhoto extends DataClass implements Insertable<KeptPhoto> {
  final String id;
  final String courierId;
  final String number;

  /// النتيجة التي صُورت معها
  final String requestId;
  final Uint8List content;
  final DateTime takenAt;

  /// وصلت نتيجتها السيرفر، فتُرفع
  final bool isDue;

  /// لماذا لم يقبلها السيرفر. تبقى هنا حتى يعرف صاحبها
  final String? refusal;
  const KeptPhoto({
    required this.id,
    required this.courierId,
    required this.number,
    required this.requestId,
    required this.content,
    required this.takenAt,
    required this.isDue,
    this.refusal,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['id'] = Variable<String>(id);
    map['courier_id'] = Variable<String>(courierId);
    map['number'] = Variable<String>(number);
    map['request_id'] = Variable<String>(requestId);
    map['content'] = Variable<Uint8List>(content);
    map['taken_at'] = Variable<DateTime>(takenAt);
    map['is_due'] = Variable<bool>(isDue);
    if (!nullToAbsent || refusal != null) {
      map['refusal'] = Variable<String>(refusal);
    }
    return map;
  }

  PhotosCompanion toCompanion(bool nullToAbsent) {
    return PhotosCompanion(
      id: Value(id),
      courierId: Value(courierId),
      number: Value(number),
      requestId: Value(requestId),
      content: Value(content),
      takenAt: Value(takenAt),
      isDue: Value(isDue),
      refusal: refusal == null && nullToAbsent ? const Value.absent() : Value(refusal),
    );
  }

  factory KeptPhoto.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return KeptPhoto(
      id: serializer.fromJson<String>(json['id']),
      courierId: serializer.fromJson<String>(json['courierId']),
      number: serializer.fromJson<String>(json['number']),
      requestId: serializer.fromJson<String>(json['requestId']),
      content: serializer.fromJson<Uint8List>(json['content']),
      takenAt: serializer.fromJson<DateTime>(json['takenAt']),
      isDue: serializer.fromJson<bool>(json['isDue']),
      refusal: serializer.fromJson<String?>(json['refusal']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'id': serializer.toJson<String>(id),
      'courierId': serializer.toJson<String>(courierId),
      'number': serializer.toJson<String>(number),
      'requestId': serializer.toJson<String>(requestId),
      'content': serializer.toJson<Uint8List>(content),
      'takenAt': serializer.toJson<DateTime>(takenAt),
      'isDue': serializer.toJson<bool>(isDue),
      'refusal': serializer.toJson<String?>(refusal),
    };
  }

  KeptPhoto copyWith({
    String? id,
    String? courierId,
    String? number,
    String? requestId,
    Uint8List? content,
    DateTime? takenAt,
    bool? isDue,
    Value<String?> refusal = const Value.absent(),
  }) => KeptPhoto(
    id: id ?? this.id,
    courierId: courierId ?? this.courierId,
    number: number ?? this.number,
    requestId: requestId ?? this.requestId,
    content: content ?? this.content,
    takenAt: takenAt ?? this.takenAt,
    isDue: isDue ?? this.isDue,
    refusal: refusal.present ? refusal.value : this.refusal,
  );
  KeptPhoto copyWithCompanion(PhotosCompanion data) {
    return KeptPhoto(
      id: data.id.present ? data.id.value : this.id,
      courierId: data.courierId.present ? data.courierId.value : this.courierId,
      number: data.number.present ? data.number.value : this.number,
      requestId: data.requestId.present ? data.requestId.value : this.requestId,
      content: data.content.present ? data.content.value : this.content,
      takenAt: data.takenAt.present ? data.takenAt.value : this.takenAt,
      isDue: data.isDue.present ? data.isDue.value : this.isDue,
      refusal: data.refusal.present ? data.refusal.value : this.refusal,
    );
  }

  @override
  String toString() {
    return (StringBuffer('KeptPhoto(')
          ..write('id: $id, ')
          ..write('courierId: $courierId, ')
          ..write('number: $number, ')
          ..write('requestId: $requestId, ')
          ..write('content: $content, ')
          ..write('takenAt: $takenAt, ')
          ..write('isDue: $isDue, ')
          ..write('refusal: $refusal')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    id,
    courierId,
    number,
    requestId,
    $driftBlobEquality.hash(content),
    takenAt,
    isDue,
    refusal,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is KeptPhoto &&
          other.id == this.id &&
          other.courierId == this.courierId &&
          other.number == this.number &&
          other.requestId == this.requestId &&
          $driftBlobEquality.equals(other.content, this.content) &&
          other.takenAt == this.takenAt &&
          other.isDue == this.isDue &&
          other.refusal == this.refusal);
}

class PhotosCompanion extends UpdateCompanion<KeptPhoto> {
  final Value<String> id;
  final Value<String> courierId;
  final Value<String> number;
  final Value<String> requestId;
  final Value<Uint8List> content;
  final Value<DateTime> takenAt;
  final Value<bool> isDue;
  final Value<String?> refusal;
  final Value<int> rowid;
  const PhotosCompanion({
    this.id = const Value.absent(),
    this.courierId = const Value.absent(),
    this.number = const Value.absent(),
    this.requestId = const Value.absent(),
    this.content = const Value.absent(),
    this.takenAt = const Value.absent(),
    this.isDue = const Value.absent(),
    this.refusal = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  PhotosCompanion.insert({
    required String id,
    required String courierId,
    required String number,
    required String requestId,
    required Uint8List content,
    required DateTime takenAt,
    this.isDue = const Value.absent(),
    this.refusal = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : id = Value(id),
       courierId = Value(courierId),
       number = Value(number),
       requestId = Value(requestId),
       content = Value(content),
       takenAt = Value(takenAt);
  static Insertable<KeptPhoto> custom({
    Expression<String>? id,
    Expression<String>? courierId,
    Expression<String>? number,
    Expression<String>? requestId,
    Expression<Uint8List>? content,
    Expression<DateTime>? takenAt,
    Expression<bool>? isDue,
    Expression<String>? refusal,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (id != null) 'id': id,
      if (courierId != null) 'courier_id': courierId,
      if (number != null) 'number': number,
      if (requestId != null) 'request_id': requestId,
      if (content != null) 'content': content,
      if (takenAt != null) 'taken_at': takenAt,
      if (isDue != null) 'is_due': isDue,
      if (refusal != null) 'refusal': refusal,
      if (rowid != null) 'rowid': rowid,
    });
  }

  PhotosCompanion copyWith({
    Value<String>? id,
    Value<String>? courierId,
    Value<String>? number,
    Value<String>? requestId,
    Value<Uint8List>? content,
    Value<DateTime>? takenAt,
    Value<bool>? isDue,
    Value<String?>? refusal,
    Value<int>? rowid,
  }) {
    return PhotosCompanion(
      id: id ?? this.id,
      courierId: courierId ?? this.courierId,
      number: number ?? this.number,
      requestId: requestId ?? this.requestId,
      content: content ?? this.content,
      takenAt: takenAt ?? this.takenAt,
      isDue: isDue ?? this.isDue,
      refusal: refusal ?? this.refusal,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (id.present) {
      map['id'] = Variable<String>(id.value);
    }
    if (courierId.present) {
      map['courier_id'] = Variable<String>(courierId.value);
    }
    if (number.present) {
      map['number'] = Variable<String>(number.value);
    }
    if (requestId.present) {
      map['request_id'] = Variable<String>(requestId.value);
    }
    if (content.present) {
      map['content'] = Variable<Uint8List>(content.value);
    }
    if (takenAt.present) {
      map['taken_at'] = Variable<DateTime>(takenAt.value);
    }
    if (isDue.present) {
      map['is_due'] = Variable<bool>(isDue.value);
    }
    if (refusal.present) {
      map['refusal'] = Variable<String>(refusal.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PhotosCompanion(')
          ..write('id: $id, ')
          ..write('courierId: $courierId, ')
          ..write('number: $number, ')
          ..write('requestId: $requestId, ')
          ..write('content: $content, ')
          ..write('takenAt: $takenAt, ')
          ..write('isDue: $isDue, ')
          ..write('refusal: $refusal, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ReportsTable extends Reports with TableInfo<$ReportsTable, KeptReport> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ReportsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _requestIdMeta = const VerificationMeta('requestId');
  @override
  late final GeneratedColumn<String> requestId = GeneratedColumn<String>(
    'request_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _courierIdMeta = const VerificationMeta('courierId');
  @override
  late final GeneratedColumn<String> courierId = GeneratedColumn<String>(
    'courier_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  late final GeneratedColumnWithTypeConverter<CourierReportKind, String> kind =
      GeneratedColumn<String>(
        'kind',
        aliasedName,
        false,
        type: DriftSqlType.string,
        requiredDuringInsert: true,
      ).withConverter<CourierReportKind>($ReportsTable.$converterkind);
  static const VerificationMeta _atMeta = const VerificationMeta('at');
  @override
  late final GeneratedColumn<DateTime> at = GeneratedColumn<DateTime>(
    'at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _numberMeta = const VerificationMeta('number');
  @override
  late final GeneratedColumn<String> number = GeneratedColumn<String>(
    'number',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _amountMeta = const VerificationMeta('amount');
  @override
  late final GeneratedColumn<int> amount = GeneratedColumn<int>(
    'amount',
    aliasedName,
    true,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _placeMeta = const VerificationMeta('place');
  @override
  late final GeneratedColumn<String> place = GeneratedColumn<String>(
    'place',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _latMeta = const VerificationMeta('lat');
  @override
  late final GeneratedColumn<double> lat = GeneratedColumn<double>(
    'lat',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _lngMeta = const VerificationMeta('lng');
  @override
  late final GeneratedColumn<double> lng = GeneratedColumn<double>(
    'lng',
    aliasedName,
    true,
    type: DriftSqlType.double,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _isSentMeta = const VerificationMeta('isSent');
  @override
  late final GeneratedColumn<bool> isSent = GeneratedColumn<bool>(
    'is_sent',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways('CHECK ("is_sent" IN (0, 1))'),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _refusalMeta = const VerificationMeta('refusal');
  @override
  late final GeneratedColumn<String> refusal = GeneratedColumn<String>(
    'refusal',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  @override
  List<GeneratedColumn> get $columns => [
    requestId,
    courierId,
    kind,
    at,
    number,
    amount,
    place,
    lat,
    lng,
    isSent,
    refusal,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'reports';
  @override
  VerificationContext validateIntegrity(
    Insertable<KeptReport> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('request_id')) {
      context.handle(
        _requestIdMeta,
        requestId.isAcceptableOrUnknown(data['request_id']!, _requestIdMeta),
      );
    } else if (isInserting) {
      context.missing(_requestIdMeta);
    }
    if (data.containsKey('courier_id')) {
      context.handle(
        _courierIdMeta,
        courierId.isAcceptableOrUnknown(data['courier_id']!, _courierIdMeta),
      );
    } else if (isInserting) {
      context.missing(_courierIdMeta);
    }
    if (data.containsKey('at')) {
      context.handle(_atMeta, at.isAcceptableOrUnknown(data['at']!, _atMeta));
    } else if (isInserting) {
      context.missing(_atMeta);
    }
    if (data.containsKey('number')) {
      context.handle(_numberMeta, number.isAcceptableOrUnknown(data['number']!, _numberMeta));
    }
    if (data.containsKey('amount')) {
      context.handle(_amountMeta, amount.isAcceptableOrUnknown(data['amount']!, _amountMeta));
    }
    if (data.containsKey('place')) {
      context.handle(_placeMeta, place.isAcceptableOrUnknown(data['place']!, _placeMeta));
    }
    if (data.containsKey('lat')) {
      context.handle(_latMeta, lat.isAcceptableOrUnknown(data['lat']!, _latMeta));
    }
    if (data.containsKey('lng')) {
      context.handle(_lngMeta, lng.isAcceptableOrUnknown(data['lng']!, _lngMeta));
    }
    if (data.containsKey('is_sent')) {
      context.handle(_isSentMeta, isSent.isAcceptableOrUnknown(data['is_sent']!, _isSentMeta));
    }
    if (data.containsKey('refusal')) {
      context.handle(_refusalMeta, refusal.isAcceptableOrUnknown(data['refusal']!, _refusalMeta));
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {requestId};
  @override
  KeptReport map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return KeptReport(
      requestId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}request_id'],
      )!,
      courierId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}courier_id'],
      )!,
      kind: $ReportsTable.$converterkind.fromSql(
        attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}kind'])!,
      ),
      at: attachedDatabase.typeMapping.read(DriftSqlType.dateTime, data['${effectivePrefix}at'])!,
      number: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}number'],
      ),
      amount: attachedDatabase.typeMapping.read(DriftSqlType.int, data['${effectivePrefix}amount']),
      place: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}place'],
      ),
      lat: attachedDatabase.typeMapping.read(DriftSqlType.double, data['${effectivePrefix}lat']),
      lng: attachedDatabase.typeMapping.read(DriftSqlType.double, data['${effectivePrefix}lng']),
      isSent: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}is_sent'],
      )!,
      refusal: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}refusal'],
      ),
    );
  }

  @override
  $ReportsTable createAlias(String alias) {
    return $ReportsTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<CourierReportKind, String, String> $converterkind =
      const EnumNameConverter<CourierReportKind>(CourierReportKind.values);
}

class KeptReport extends DataClass implements Insertable<KeptReport> {
  final String requestId;
  final String courierId;
  final CourierReportKind kind;
  final DateTime at;
  final String? number;
  final int? amount;
  final String? place;
  final double? lat;
  final double? lng;
  final bool isSent;

  /// لماذا لم يقبله السيرفر
  final String? refusal;
  const KeptReport({
    required this.requestId,
    required this.courierId,
    required this.kind,
    required this.at,
    this.number,
    this.amount,
    this.place,
    this.lat,
    this.lng,
    required this.isSent,
    this.refusal,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['request_id'] = Variable<String>(requestId);
    map['courier_id'] = Variable<String>(courierId);
    {
      map['kind'] = Variable<String>($ReportsTable.$converterkind.toSql(kind));
    }
    map['at'] = Variable<DateTime>(at);
    if (!nullToAbsent || number != null) {
      map['number'] = Variable<String>(number);
    }
    if (!nullToAbsent || amount != null) {
      map['amount'] = Variable<int>(amount);
    }
    if (!nullToAbsent || place != null) {
      map['place'] = Variable<String>(place);
    }
    if (!nullToAbsent || lat != null) {
      map['lat'] = Variable<double>(lat);
    }
    if (!nullToAbsent || lng != null) {
      map['lng'] = Variable<double>(lng);
    }
    map['is_sent'] = Variable<bool>(isSent);
    if (!nullToAbsent || refusal != null) {
      map['refusal'] = Variable<String>(refusal);
    }
    return map;
  }

  ReportsCompanion toCompanion(bool nullToAbsent) {
    return ReportsCompanion(
      requestId: Value(requestId),
      courierId: Value(courierId),
      kind: Value(kind),
      at: Value(at),
      number: number == null && nullToAbsent ? const Value.absent() : Value(number),
      amount: amount == null && nullToAbsent ? const Value.absent() : Value(amount),
      place: place == null && nullToAbsent ? const Value.absent() : Value(place),
      lat: lat == null && nullToAbsent ? const Value.absent() : Value(lat),
      lng: lng == null && nullToAbsent ? const Value.absent() : Value(lng),
      isSent: Value(isSent),
      refusal: refusal == null && nullToAbsent ? const Value.absent() : Value(refusal),
    );
  }

  factory KeptReport.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return KeptReport(
      requestId: serializer.fromJson<String>(json['requestId']),
      courierId: serializer.fromJson<String>(json['courierId']),
      kind: $ReportsTable.$converterkind.fromJson(serializer.fromJson<String>(json['kind'])),
      at: serializer.fromJson<DateTime>(json['at']),
      number: serializer.fromJson<String?>(json['number']),
      amount: serializer.fromJson<int?>(json['amount']),
      place: serializer.fromJson<String?>(json['place']),
      lat: serializer.fromJson<double?>(json['lat']),
      lng: serializer.fromJson<double?>(json['lng']),
      isSent: serializer.fromJson<bool>(json['isSent']),
      refusal: serializer.fromJson<String?>(json['refusal']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'requestId': serializer.toJson<String>(requestId),
      'courierId': serializer.toJson<String>(courierId),
      'kind': serializer.toJson<String>($ReportsTable.$converterkind.toJson(kind)),
      'at': serializer.toJson<DateTime>(at),
      'number': serializer.toJson<String?>(number),
      'amount': serializer.toJson<int?>(amount),
      'place': serializer.toJson<String?>(place),
      'lat': serializer.toJson<double?>(lat),
      'lng': serializer.toJson<double?>(lng),
      'isSent': serializer.toJson<bool>(isSent),
      'refusal': serializer.toJson<String?>(refusal),
    };
  }

  KeptReport copyWith({
    String? requestId,
    String? courierId,
    CourierReportKind? kind,
    DateTime? at,
    Value<String?> number = const Value.absent(),
    Value<int?> amount = const Value.absent(),
    Value<String?> place = const Value.absent(),
    Value<double?> lat = const Value.absent(),
    Value<double?> lng = const Value.absent(),
    bool? isSent,
    Value<String?> refusal = const Value.absent(),
  }) => KeptReport(
    requestId: requestId ?? this.requestId,
    courierId: courierId ?? this.courierId,
    kind: kind ?? this.kind,
    at: at ?? this.at,
    number: number.present ? number.value : this.number,
    amount: amount.present ? amount.value : this.amount,
    place: place.present ? place.value : this.place,
    lat: lat.present ? lat.value : this.lat,
    lng: lng.present ? lng.value : this.lng,
    isSent: isSent ?? this.isSent,
    refusal: refusal.present ? refusal.value : this.refusal,
  );
  KeptReport copyWithCompanion(ReportsCompanion data) {
    return KeptReport(
      requestId: data.requestId.present ? data.requestId.value : this.requestId,
      courierId: data.courierId.present ? data.courierId.value : this.courierId,
      kind: data.kind.present ? data.kind.value : this.kind,
      at: data.at.present ? data.at.value : this.at,
      number: data.number.present ? data.number.value : this.number,
      amount: data.amount.present ? data.amount.value : this.amount,
      place: data.place.present ? data.place.value : this.place,
      lat: data.lat.present ? data.lat.value : this.lat,
      lng: data.lng.present ? data.lng.value : this.lng,
      isSent: data.isSent.present ? data.isSent.value : this.isSent,
      refusal: data.refusal.present ? data.refusal.value : this.refusal,
    );
  }

  @override
  String toString() {
    return (StringBuffer('KeptReport(')
          ..write('requestId: $requestId, ')
          ..write('courierId: $courierId, ')
          ..write('kind: $kind, ')
          ..write('at: $at, ')
          ..write('number: $number, ')
          ..write('amount: $amount, ')
          ..write('place: $place, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('isSent: $isSent, ')
          ..write('refusal: $refusal')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode =>
      Object.hash(requestId, courierId, kind, at, number, amount, place, lat, lng, isSent, refusal);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is KeptReport &&
          other.requestId == this.requestId &&
          other.courierId == this.courierId &&
          other.kind == this.kind &&
          other.at == this.at &&
          other.number == this.number &&
          other.amount == this.amount &&
          other.place == this.place &&
          other.lat == this.lat &&
          other.lng == this.lng &&
          other.isSent == this.isSent &&
          other.refusal == this.refusal);
}

class ReportsCompanion extends UpdateCompanion<KeptReport> {
  final Value<String> requestId;
  final Value<String> courierId;
  final Value<CourierReportKind> kind;
  final Value<DateTime> at;
  final Value<String?> number;
  final Value<int?> amount;
  final Value<String?> place;
  final Value<double?> lat;
  final Value<double?> lng;
  final Value<bool> isSent;
  final Value<String?> refusal;
  final Value<int> rowid;
  const ReportsCompanion({
    this.requestId = const Value.absent(),
    this.courierId = const Value.absent(),
    this.kind = const Value.absent(),
    this.at = const Value.absent(),
    this.number = const Value.absent(),
    this.amount = const Value.absent(),
    this.place = const Value.absent(),
    this.lat = const Value.absent(),
    this.lng = const Value.absent(),
    this.isSent = const Value.absent(),
    this.refusal = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  ReportsCompanion.insert({
    required String requestId,
    required String courierId,
    required CourierReportKind kind,
    required DateTime at,
    this.number = const Value.absent(),
    this.amount = const Value.absent(),
    this.place = const Value.absent(),
    this.lat = const Value.absent(),
    this.lng = const Value.absent(),
    this.isSent = const Value.absent(),
    this.refusal = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : requestId = Value(requestId),
       courierId = Value(courierId),
       kind = Value(kind),
       at = Value(at);
  static Insertable<KeptReport> custom({
    Expression<String>? requestId,
    Expression<String>? courierId,
    Expression<String>? kind,
    Expression<DateTime>? at,
    Expression<String>? number,
    Expression<int>? amount,
    Expression<String>? place,
    Expression<double>? lat,
    Expression<double>? lng,
    Expression<bool>? isSent,
    Expression<String>? refusal,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (requestId != null) 'request_id': requestId,
      if (courierId != null) 'courier_id': courierId,
      if (kind != null) 'kind': kind,
      if (at != null) 'at': at,
      if (number != null) 'number': number,
      if (amount != null) 'amount': amount,
      if (place != null) 'place': place,
      if (lat != null) 'lat': lat,
      if (lng != null) 'lng': lng,
      if (isSent != null) 'is_sent': isSent,
      if (refusal != null) 'refusal': refusal,
      if (rowid != null) 'rowid': rowid,
    });
  }

  ReportsCompanion copyWith({
    Value<String>? requestId,
    Value<String>? courierId,
    Value<CourierReportKind>? kind,
    Value<DateTime>? at,
    Value<String?>? number,
    Value<int?>? amount,
    Value<String?>? place,
    Value<double?>? lat,
    Value<double?>? lng,
    Value<bool>? isSent,
    Value<String?>? refusal,
    Value<int>? rowid,
  }) {
    return ReportsCompanion(
      requestId: requestId ?? this.requestId,
      courierId: courierId ?? this.courierId,
      kind: kind ?? this.kind,
      at: at ?? this.at,
      number: number ?? this.number,
      amount: amount ?? this.amount,
      place: place ?? this.place,
      lat: lat ?? this.lat,
      lng: lng ?? this.lng,
      isSent: isSent ?? this.isSent,
      refusal: refusal ?? this.refusal,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (requestId.present) {
      map['request_id'] = Variable<String>(requestId.value);
    }
    if (courierId.present) {
      map['courier_id'] = Variable<String>(courierId.value);
    }
    if (kind.present) {
      map['kind'] = Variable<String>($ReportsTable.$converterkind.toSql(kind.value));
    }
    if (at.present) {
      map['at'] = Variable<DateTime>(at.value);
    }
    if (number.present) {
      map['number'] = Variable<String>(number.value);
    }
    if (amount.present) {
      map['amount'] = Variable<int>(amount.value);
    }
    if (place.present) {
      map['place'] = Variable<String>(place.value);
    }
    if (lat.present) {
      map['lat'] = Variable<double>(lat.value);
    }
    if (lng.present) {
      map['lng'] = Variable<double>(lng.value);
    }
    if (isSent.present) {
      map['is_sent'] = Variable<bool>(isSent.value);
    }
    if (refusal.present) {
      map['refusal'] = Variable<String>(refusal.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ReportsCompanion(')
          ..write('requestId: $requestId, ')
          ..write('courierId: $courierId, ')
          ..write('kind: $kind, ')
          ..write('at: $at, ')
          ..write('number: $number, ')
          ..write('amount: $amount, ')
          ..write('place: $place, ')
          ..write('lat: $lat, ')
          ..write('lng: $lng, ')
          ..write('isSent: $isSent, ')
          ..write('refusal: $refusal, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ApprovalsTable extends Approvals with TableInfo<$ApprovalsTable, HeardApproval> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ApprovalsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _courierIdMeta = const VerificationMeta('courierId');
  @override
  late final GeneratedColumn<String> courierId = GeneratedColumn<String>(
    'courier_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _numberMeta = const VerificationMeta('number');
  @override
  late final GeneratedColumn<String> number = GeneratedColumn<String>(
    'number',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _amountMeta = const VerificationMeta('amount');
  @override
  late final GeneratedColumn<int> amount = GeneratedColumn<int>(
    'amount',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _backMeta = const VerificationMeta('back');
  @override
  late final GeneratedColumn<String> back = GeneratedColumn<String>(
    'back',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _codeMeta = const VerificationMeta('code');
  @override
  late final GeneratedColumn<String> code = GeneratedColumn<String>(
    'code',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [courierId, number, amount, back, code];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'approvals';
  @override
  VerificationContext validateIntegrity(
    Insertable<HeardApproval> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('courier_id')) {
      context.handle(
        _courierIdMeta,
        courierId.isAcceptableOrUnknown(data['courier_id']!, _courierIdMeta),
      );
    } else if (isInserting) {
      context.missing(_courierIdMeta);
    }
    if (data.containsKey('number')) {
      context.handle(_numberMeta, number.isAcceptableOrUnknown(data['number']!, _numberMeta));
    } else if (isInserting) {
      context.missing(_numberMeta);
    }
    if (data.containsKey('amount')) {
      context.handle(_amountMeta, amount.isAcceptableOrUnknown(data['amount']!, _amountMeta));
    } else if (isInserting) {
      context.missing(_amountMeta);
    }
    if (data.containsKey('back')) {
      context.handle(_backMeta, back.isAcceptableOrUnknown(data['back']!, _backMeta));
    }
    if (data.containsKey('code')) {
      context.handle(_codeMeta, code.isAcceptableOrUnknown(data['code']!, _codeMeta));
    } else if (isInserting) {
      context.missing(_codeMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {courierId, number};
  @override
  HeardApproval map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return HeardApproval(
      courierId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}courier_id'],
      )!,
      number: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}number'],
      )!,
      amount: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}amount'],
      )!,
      back: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}back']),
      code: attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}code'])!,
    );
  }

  @override
  $ApprovalsTable createAlias(String alias) {
    return $ApprovalsTable(attachedDatabase, alias);
  }
}

class HeardApproval extends DataClass implements Insertable<HeardApproval> {
  final String courierId;
  final String number;
  final int amount;

  /// ما يستلمه من الزبون مع النقد
  final String? back;
  final String code;
  const HeardApproval({
    required this.courierId,
    required this.number,
    required this.amount,
    this.back,
    required this.code,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['courier_id'] = Variable<String>(courierId);
    map['number'] = Variable<String>(number);
    map['amount'] = Variable<int>(amount);
    if (!nullToAbsent || back != null) {
      map['back'] = Variable<String>(back);
    }
    map['code'] = Variable<String>(code);
    return map;
  }

  ApprovalsCompanion toCompanion(bool nullToAbsent) {
    return ApprovalsCompanion(
      courierId: Value(courierId),
      number: Value(number),
      amount: Value(amount),
      back: back == null && nullToAbsent ? const Value.absent() : Value(back),
      code: Value(code),
    );
  }

  factory HeardApproval.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return HeardApproval(
      courierId: serializer.fromJson<String>(json['courierId']),
      number: serializer.fromJson<String>(json['number']),
      amount: serializer.fromJson<int>(json['amount']),
      back: serializer.fromJson<String?>(json['back']),
      code: serializer.fromJson<String>(json['code']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'courierId': serializer.toJson<String>(courierId),
      'number': serializer.toJson<String>(number),
      'amount': serializer.toJson<int>(amount),
      'back': serializer.toJson<String?>(back),
      'code': serializer.toJson<String>(code),
    };
  }

  HeardApproval copyWith({
    String? courierId,
    String? number,
    int? amount,
    Value<String?> back = const Value.absent(),
    String? code,
  }) => HeardApproval(
    courierId: courierId ?? this.courierId,
    number: number ?? this.number,
    amount: amount ?? this.amount,
    back: back.present ? back.value : this.back,
    code: code ?? this.code,
  );
  HeardApproval copyWithCompanion(ApprovalsCompanion data) {
    return HeardApproval(
      courierId: data.courierId.present ? data.courierId.value : this.courierId,
      number: data.number.present ? data.number.value : this.number,
      amount: data.amount.present ? data.amount.value : this.amount,
      back: data.back.present ? data.back.value : this.back,
      code: data.code.present ? data.code.value : this.code,
    );
  }

  @override
  String toString() {
    return (StringBuffer('HeardApproval(')
          ..write('courierId: $courierId, ')
          ..write('number: $number, ')
          ..write('amount: $amount, ')
          ..write('back: $back, ')
          ..write('code: $code')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(courierId, number, amount, back, code);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is HeardApproval &&
          other.courierId == this.courierId &&
          other.number == this.number &&
          other.amount == this.amount &&
          other.back == this.back &&
          other.code == this.code);
}

class ApprovalsCompanion extends UpdateCompanion<HeardApproval> {
  final Value<String> courierId;
  final Value<String> number;
  final Value<int> amount;
  final Value<String?> back;
  final Value<String> code;
  final Value<int> rowid;
  const ApprovalsCompanion({
    this.courierId = const Value.absent(),
    this.number = const Value.absent(),
    this.amount = const Value.absent(),
    this.back = const Value.absent(),
    this.code = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  ApprovalsCompanion.insert({
    required String courierId,
    required String number,
    required int amount,
    this.back = const Value.absent(),
    required String code,
    this.rowid = const Value.absent(),
  }) : courierId = Value(courierId),
       number = Value(number),
       amount = Value(amount),
       code = Value(code);
  static Insertable<HeardApproval> custom({
    Expression<String>? courierId,
    Expression<String>? number,
    Expression<int>? amount,
    Expression<String>? back,
    Expression<String>? code,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (courierId != null) 'courier_id': courierId,
      if (number != null) 'number': number,
      if (amount != null) 'amount': amount,
      if (back != null) 'back': back,
      if (code != null) 'code': code,
      if (rowid != null) 'rowid': rowid,
    });
  }

  ApprovalsCompanion copyWith({
    Value<String>? courierId,
    Value<String>? number,
    Value<int>? amount,
    Value<String?>? back,
    Value<String>? code,
    Value<int>? rowid,
  }) {
    return ApprovalsCompanion(
      courierId: courierId ?? this.courierId,
      number: number ?? this.number,
      amount: amount ?? this.amount,
      back: back ?? this.back,
      code: code ?? this.code,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (courierId.present) {
      map['courier_id'] = Variable<String>(courierId.value);
    }
    if (number.present) {
      map['number'] = Variable<String>(number.value);
    }
    if (amount.present) {
      map['amount'] = Variable<int>(amount.value);
    }
    if (back.present) {
      map['back'] = Variable<String>(back.value);
    }
    if (code.present) {
      map['code'] = Variable<String>(code.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ApprovalsCompanion(')
          ..write('courierId: $courierId, ')
          ..write('number: $number, ')
          ..write('amount: $amount, ')
          ..write('back: $back, ')
          ..write('code: $code, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $ListsTable extends Lists with TableInfo<$ListsTable, KeptContent> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $ListsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _courierIdMeta = const VerificationMeta('courierId');
  @override
  late final GeneratedColumn<String> courierId = GeneratedColumn<String>(
    'courier_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  late final GeneratedColumnWithTypeConverter<KeptList, String> name = GeneratedColumn<String>(
    'name',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  ).withConverter<KeptList>($ListsTable.$convertername);
  static const VerificationMeta _contentMeta = const VerificationMeta('content');
  @override
  late final GeneratedColumn<String> content = GeneratedColumn<String>(
    'content',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [courierId, name, content];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'lists';
  @override
  VerificationContext validateIntegrity(
    Insertable<KeptContent> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('courier_id')) {
      context.handle(
        _courierIdMeta,
        courierId.isAcceptableOrUnknown(data['courier_id']!, _courierIdMeta),
      );
    } else if (isInserting) {
      context.missing(_courierIdMeta);
    }
    if (data.containsKey('content')) {
      context.handle(_contentMeta, content.isAcceptableOrUnknown(data['content']!, _contentMeta));
    } else if (isInserting) {
      context.missing(_contentMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {courierId, name};
  @override
  KeptContent map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return KeptContent(
      courierId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}courier_id'],
      )!,
      name: $ListsTable.$convertername.fromSql(
        attachedDatabase.typeMapping.read(DriftSqlType.string, data['${effectivePrefix}name'])!,
      ),
      content: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}content'],
      )!,
    );
  }

  @override
  $ListsTable createAlias(String alias) {
    return $ListsTable(attachedDatabase, alias);
  }

  static JsonTypeConverter2<KeptList, String, String> $convertername =
      const EnumNameConverter<KeptList>(KeptList.values);
}

class KeptContent extends DataClass implements Insertable<KeptContent> {
  final String courierId;
  final KeptList name;
  final String content;
  const KeptContent({required this.courierId, required this.name, required this.content});
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['courier_id'] = Variable<String>(courierId);
    {
      map['name'] = Variable<String>($ListsTable.$convertername.toSql(name));
    }
    map['content'] = Variable<String>(content);
    return map;
  }

  ListsCompanion toCompanion(bool nullToAbsent) {
    return ListsCompanion(courierId: Value(courierId), name: Value(name), content: Value(content));
  }

  factory KeptContent.fromJson(Map<String, dynamic> json, {ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return KeptContent(
      courierId: serializer.fromJson<String>(json['courierId']),
      name: $ListsTable.$convertername.fromJson(serializer.fromJson<String>(json['name'])),
      content: serializer.fromJson<String>(json['content']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'courierId': serializer.toJson<String>(courierId),
      'name': serializer.toJson<String>($ListsTable.$convertername.toJson(name)),
      'content': serializer.toJson<String>(content),
    };
  }

  KeptContent copyWith({String? courierId, KeptList? name, String? content}) => KeptContent(
    courierId: courierId ?? this.courierId,
    name: name ?? this.name,
    content: content ?? this.content,
  );
  KeptContent copyWithCompanion(ListsCompanion data) {
    return KeptContent(
      courierId: data.courierId.present ? data.courierId.value : this.courierId,
      name: data.name.present ? data.name.value : this.name,
      content: data.content.present ? data.content.value : this.content,
    );
  }

  @override
  String toString() {
    return (StringBuffer('KeptContent(')
          ..write('courierId: $courierId, ')
          ..write('name: $name, ')
          ..write('content: $content')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(courierId, name, content);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is KeptContent &&
          other.courierId == this.courierId &&
          other.name == this.name &&
          other.content == this.content);
}

class ListsCompanion extends UpdateCompanion<KeptContent> {
  final Value<String> courierId;
  final Value<KeptList> name;
  final Value<String> content;
  final Value<int> rowid;
  const ListsCompanion({
    this.courierId = const Value.absent(),
    this.name = const Value.absent(),
    this.content = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  ListsCompanion.insert({
    required String courierId,
    required KeptList name,
    required String content,
    this.rowid = const Value.absent(),
  }) : courierId = Value(courierId),
       name = Value(name),
       content = Value(content);
  static Insertable<KeptContent> custom({
    Expression<String>? courierId,
    Expression<String>? name,
    Expression<String>? content,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (courierId != null) 'courier_id': courierId,
      if (name != null) 'name': name,
      if (content != null) 'content': content,
      if (rowid != null) 'rowid': rowid,
    });
  }

  ListsCompanion copyWith({
    Value<String>? courierId,
    Value<KeptList>? name,
    Value<String>? content,
    Value<int>? rowid,
  }) {
    return ListsCompanion(
      courierId: courierId ?? this.courierId,
      name: name ?? this.name,
      content: content ?? this.content,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (courierId.present) {
      map['courier_id'] = Variable<String>(courierId.value);
    }
    if (name.present) {
      map['name'] = Variable<String>($ListsTable.$convertername.toSql(name.value));
    }
    if (content.present) {
      map['content'] = Variable<String>(content.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('ListsCompanion(')
          ..write('courierId: $courierId, ')
          ..write('name: $name, ')
          ..write('content: $content, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

abstract class _$PhoneStore extends GeneratedDatabase {
  _$PhoneStore(QueryExecutor e) : super(e);
  $PhoneStoreManager get managers => $PhoneStoreManager(this);
  late final $AccountsTable accounts = $AccountsTable(this);
  late final $DaysTable days = $DaysTable(this);
  late final $ResultsTable results = $ResultsTable(this);
  late final $PhotosTable photos = $PhotosTable(this);
  late final $ReportsTable reports = $ReportsTable(this);
  late final $ApprovalsTable approvals = $ApprovalsTable(this);
  late final $ListsTable lists = $ListsTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities => [
    accounts,
    days,
    results,
    photos,
    reports,
    approvals,
    lists,
  ];
  @override
  DriftDatabaseOptions get options => const DriftDatabaseOptions(storeDateTimeAsText: true);
}

typedef $$AccountsTableCreateCompanionBuilder = AccountsCompanion Function({
  required String id,
  required String content,
  Value<int> rowid,
});
typedef $$AccountsTableUpdateCompanionBuilder = AccountsCompanion Function({
  Value<String> id,
  Value<String> content,
  Value<int> rowid,
});

class $$AccountsTableFilterComposer extends Composer<_$PhoneStore, $AccountsTable> {
  $$AccountsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnFilters(column));
}

class $$AccountsTableOrderingComposer extends Composer<_$PhoneStore, $AccountsTable> {
  $$AccountsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnOrderings(column));
}

class $$AccountsTableAnnotationComposer extends Composer<_$PhoneStore, $AccountsTable> {
  $$AccountsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => column);
}

class $$AccountsTableTableManager
    extends
        RootTableManager<
          _$PhoneStore,
          $AccountsTable,
          Account,
          $$AccountsTableFilterComposer,
          $$AccountsTableOrderingComposer,
          $$AccountsTableAnnotationComposer,
          $$AccountsTableCreateCompanionBuilder,
          $$AccountsTableUpdateCompanionBuilder,
          (Account, BaseReferences<_$PhoneStore, $AccountsTable, Account>),
          Account,
          PrefetchHooks Function()
        > {
  $$AccountsTableTableManager(_$PhoneStore db, $AccountsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$AccountsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$AccountsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$AccountsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback: ({
            Value<String> id = const Value.absent(),
            Value<String> content = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) => AccountsCompanion(id: id, content: content, rowid: rowid),
          createCompanionCallback: ({
            required String id,
            required String content,
            Value<int> rowid = const Value.absent(),
          }) => AccountsCompanion.insert(id: id, content: content, rowid: rowid),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$AccountsTable, Account>(table),
                  BaseReferences<_$PhoneStore, $AccountsTable, Account>(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$AccountsTableProcessedTableManager =
    ProcessedTableManager<
      _$PhoneStore,
      $AccountsTable,
      Account,
      $$AccountsTableFilterComposer,
      $$AccountsTableOrderingComposer,
      $$AccountsTableAnnotationComposer,
      $$AccountsTableCreateCompanionBuilder,
      $$AccountsTableUpdateCompanionBuilder,
      (Account, BaseReferences<_$PhoneStore, $AccountsTable, Account>),
      Account,
      PrefetchHooks Function()
    >;
typedef $$DaysTableCreateCompanionBuilder = DaysCompanion Function({
  required String courierId,
  required String content,
  Value<int> rowid,
});
typedef $$DaysTableUpdateCompanionBuilder = DaysCompanion Function({
  Value<String> courierId,
  Value<String> content,
  Value<int> rowid,
});

class $$DaysTableFilterComposer extends Composer<_$PhoneStore, $DaysTable> {
  $$DaysTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnFilters(column));
}

class $$DaysTableOrderingComposer extends Composer<_$PhoneStore, $DaysTable> {
  $$DaysTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnOrderings(column));
}

class $$DaysTableAnnotationComposer extends Composer<_$PhoneStore, $DaysTable> {
  $$DaysTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => column);

  GeneratedColumn<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => column);
}

class $$DaysTableTableManager
    extends
        RootTableManager<
          _$PhoneStore,
          $DaysTable,
          Day,
          $$DaysTableFilterComposer,
          $$DaysTableOrderingComposer,
          $$DaysTableAnnotationComposer,
          $$DaysTableCreateCompanionBuilder,
          $$DaysTableUpdateCompanionBuilder,
          (Day, BaseReferences<_$PhoneStore, $DaysTable, Day>),
          Day,
          PrefetchHooks Function()
        > {
  $$DaysTableTableManager(_$PhoneStore db, $DaysTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$DaysTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$DaysTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () => $$DaysTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback: ({
            Value<String> courierId = const Value.absent(),
            Value<String> content = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) => DaysCompanion(courierId: courierId, content: content, rowid: rowid),
          createCompanionCallback: ({
            required String courierId,
            required String content,
            Value<int> rowid = const Value.absent(),
          }) => DaysCompanion.insert(courierId: courierId, content: content, rowid: rowid),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$DaysTable, Day>(table),
                  BaseReferences<_$PhoneStore, $DaysTable, Day>(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$DaysTableProcessedTableManager =
    ProcessedTableManager<
      _$PhoneStore,
      $DaysTable,
      Day,
      $$DaysTableFilterComposer,
      $$DaysTableOrderingComposer,
      $$DaysTableAnnotationComposer,
      $$DaysTableCreateCompanionBuilder,
      $$DaysTableUpdateCompanionBuilder,
      (Day, BaseReferences<_$PhoneStore, $DaysTable, Day>),
      Day,
      PrefetchHooks Function()
    >;
typedef $$ResultsTableCreateCompanionBuilder = ResultsCompanion Function({
  Value<int> id,
  required String requestId,
  required String courierId,
  required String number,
  Value<String?> recipientName,
  required CourierResult result,
  required DateTime at,
  required String knownAt,
  Value<int?> collected,
  Value<String?> approvalCode,
  Value<FailureReason?> reason,
  Value<int?> reasonId,
  Value<String?> reasonText,
  Value<int?> feePaid,
  Value<String?> postponedTo,
  Value<String?> note,
  Value<double?> lat,
  Value<double?> lng,
  Value<ResultOutcome?> outcome,
  Value<String?> message,
});
typedef $$ResultsTableUpdateCompanionBuilder = ResultsCompanion Function({
  Value<int> id,
  Value<String> requestId,
  Value<String> courierId,
  Value<String> number,
  Value<String?> recipientName,
  Value<CourierResult> result,
  Value<DateTime> at,
  Value<String> knownAt,
  Value<int?> collected,
  Value<String?> approvalCode,
  Value<FailureReason?> reason,
  Value<int?> reasonId,
  Value<String?> reasonText,
  Value<int?> feePaid,
  Value<String?> postponedTo,
  Value<String?> note,
  Value<double?> lat,
  Value<double?> lng,
  Value<ResultOutcome?> outcome,
  Value<String?> message,
});

class $$ResultsTableFilterComposer extends Composer<_$PhoneStore, $ResultsTable> {
  $$ResultsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get recipientName =>
      $composableBuilder(column: $table.recipientName, builder: (column) => ColumnFilters(column));

  ColumnWithTypeConverterFilters<CourierResult, CourierResult, String> get result =>
      $composableBuilder(
        column: $table.result,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnFilters<DateTime> get at =>
      $composableBuilder(column: $table.at, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get knownAt =>
      $composableBuilder(column: $table.knownAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get collected =>
      $composableBuilder(column: $table.collected, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get approvalCode =>
      $composableBuilder(column: $table.approvalCode, builder: (column) => ColumnFilters(column));

  ColumnWithTypeConverterFilters<FailureReason?, FailureReason, String> get reason =>
      $composableBuilder(
        column: $table.reason,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnFilters<int> get reasonId =>
      $composableBuilder(column: $table.reasonId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get reasonText =>
      $composableBuilder(column: $table.reasonText, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get feePaid =>
      $composableBuilder(column: $table.feePaid, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get postponedTo =>
      $composableBuilder(column: $table.postponedTo, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get note =>
      $composableBuilder(column: $table.note, builder: (column) => ColumnFilters(column));

  ColumnFilters<double> get lat =>
      $composableBuilder(column: $table.lat, builder: (column) => ColumnFilters(column));

  ColumnFilters<double> get lng =>
      $composableBuilder(column: $table.lng, builder: (column) => ColumnFilters(column));

  ColumnWithTypeConverterFilters<ResultOutcome?, ResultOutcome, String> get outcome =>
      $composableBuilder(
        column: $table.outcome,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnFilters<String> get message =>
      $composableBuilder(column: $table.message, builder: (column) => ColumnFilters(column));
}

class $$ResultsTableOrderingComposer extends Composer<_$PhoneStore, $ResultsTable> {
  $$ResultsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<int> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get recipientName => $composableBuilder(
    column: $table.recipientName,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get result =>
      $composableBuilder(column: $table.result, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get at =>
      $composableBuilder(column: $table.at, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get knownAt =>
      $composableBuilder(column: $table.knownAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get collected =>
      $composableBuilder(column: $table.collected, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get approvalCode =>
      $composableBuilder(column: $table.approvalCode, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get reason =>
      $composableBuilder(column: $table.reason, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get reasonId =>
      $composableBuilder(column: $table.reasonId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get reasonText =>
      $composableBuilder(column: $table.reasonText, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get feePaid =>
      $composableBuilder(column: $table.feePaid, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get postponedTo =>
      $composableBuilder(column: $table.postponedTo, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get note =>
      $composableBuilder(column: $table.note, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<double> get lat =>
      $composableBuilder(column: $table.lat, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<double> get lng =>
      $composableBuilder(column: $table.lng, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get outcome =>
      $composableBuilder(column: $table.outcome, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get message =>
      $composableBuilder(column: $table.message, builder: (column) => ColumnOrderings(column));
}

class $$ResultsTableAnnotationComposer extends Composer<_$PhoneStore, $ResultsTable> {
  $$ResultsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<int> get id => $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => column);

  GeneratedColumn<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => column);

  GeneratedColumn<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => column);

  GeneratedColumn<String> get recipientName =>
      $composableBuilder(column: $table.recipientName, builder: (column) => column);

  GeneratedColumnWithTypeConverter<CourierResult, String> get result =>
      $composableBuilder(column: $table.result, builder: (column) => column);

  GeneratedColumn<DateTime> get at =>
      $composableBuilder(column: $table.at, builder: (column) => column);

  GeneratedColumn<String> get knownAt =>
      $composableBuilder(column: $table.knownAt, builder: (column) => column);

  GeneratedColumn<int> get collected =>
      $composableBuilder(column: $table.collected, builder: (column) => column);

  GeneratedColumn<String> get approvalCode =>
      $composableBuilder(column: $table.approvalCode, builder: (column) => column);

  GeneratedColumnWithTypeConverter<FailureReason?, String> get reason =>
      $composableBuilder(column: $table.reason, builder: (column) => column);

  GeneratedColumn<int> get reasonId =>
      $composableBuilder(column: $table.reasonId, builder: (column) => column);

  GeneratedColumn<String> get reasonText =>
      $composableBuilder(column: $table.reasonText, builder: (column) => column);

  GeneratedColumn<int> get feePaid =>
      $composableBuilder(column: $table.feePaid, builder: (column) => column);

  GeneratedColumn<String> get postponedTo =>
      $composableBuilder(column: $table.postponedTo, builder: (column) => column);

  GeneratedColumn<String> get note =>
      $composableBuilder(column: $table.note, builder: (column) => column);

  GeneratedColumn<double> get lat =>
      $composableBuilder(column: $table.lat, builder: (column) => column);

  GeneratedColumn<double> get lng =>
      $composableBuilder(column: $table.lng, builder: (column) => column);

  GeneratedColumnWithTypeConverter<ResultOutcome?, String> get outcome =>
      $composableBuilder(column: $table.outcome, builder: (column) => column);

  GeneratedColumn<String> get message =>
      $composableBuilder(column: $table.message, builder: (column) => column);
}

class $$ResultsTableTableManager
    extends
        RootTableManager<
          _$PhoneStore,
          $ResultsTable,
          RecordedResult,
          $$ResultsTableFilterComposer,
          $$ResultsTableOrderingComposer,
          $$ResultsTableAnnotationComposer,
          $$ResultsTableCreateCompanionBuilder,
          $$ResultsTableUpdateCompanionBuilder,
          (RecordedResult, BaseReferences<_$PhoneStore, $ResultsTable, RecordedResult>),
          RecordedResult,
          PrefetchHooks Function()
        > {
  $$ResultsTableTableManager(_$PhoneStore db, $ResultsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$ResultsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$ResultsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$ResultsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                Value<String> requestId = const Value.absent(),
                Value<String> courierId = const Value.absent(),
                Value<String> number = const Value.absent(),
                Value<String?> recipientName = const Value.absent(),
                Value<CourierResult> result = const Value.absent(),
                Value<DateTime> at = const Value.absent(),
                Value<String> knownAt = const Value.absent(),
                Value<int?> collected = const Value.absent(),
                Value<String?> approvalCode = const Value.absent(),
                Value<FailureReason?> reason = const Value.absent(),
                Value<int?> reasonId = const Value.absent(),
                Value<String?> reasonText = const Value.absent(),
                Value<int?> feePaid = const Value.absent(),
                Value<String?> postponedTo = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<double?> lat = const Value.absent(),
                Value<double?> lng = const Value.absent(),
                Value<ResultOutcome?> outcome = const Value.absent(),
                Value<String?> message = const Value.absent(),
              }) => ResultsCompanion(
                id: id,
                requestId: requestId,
                courierId: courierId,
                number: number,
                recipientName: recipientName,
                result: result,
                at: at,
                knownAt: knownAt,
                collected: collected,
                approvalCode: approvalCode,
                reason: reason,
                reasonId: reasonId,
                reasonText: reasonText,
                feePaid: feePaid,
                postponedTo: postponedTo,
                note: note,
                lat: lat,
                lng: lng,
                outcome: outcome,
                message: message,
              ),
          createCompanionCallback:
              ({
                Value<int> id = const Value.absent(),
                required String requestId,
                required String courierId,
                required String number,
                Value<String?> recipientName = const Value.absent(),
                required CourierResult result,
                required DateTime at,
                required String knownAt,
                Value<int?> collected = const Value.absent(),
                Value<String?> approvalCode = const Value.absent(),
                Value<FailureReason?> reason = const Value.absent(),
                Value<int?> reasonId = const Value.absent(),
                Value<String?> reasonText = const Value.absent(),
                Value<int?> feePaid = const Value.absent(),
                Value<String?> postponedTo = const Value.absent(),
                Value<String?> note = const Value.absent(),
                Value<double?> lat = const Value.absent(),
                Value<double?> lng = const Value.absent(),
                Value<ResultOutcome?> outcome = const Value.absent(),
                Value<String?> message = const Value.absent(),
              }) => ResultsCompanion.insert(
                id: id,
                requestId: requestId,
                courierId: courierId,
                number: number,
                recipientName: recipientName,
                result: result,
                at: at,
                knownAt: knownAt,
                collected: collected,
                approvalCode: approvalCode,
                reason: reason,
                reasonId: reasonId,
                reasonText: reasonText,
                feePaid: feePaid,
                postponedTo: postponedTo,
                note: note,
                lat: lat,
                lng: lng,
                outcome: outcome,
                message: message,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ResultsTable, RecordedResult>(table),
                  BaseReferences<_$PhoneStore, $ResultsTable, RecordedResult>(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ResultsTableProcessedTableManager =
    ProcessedTableManager<
      _$PhoneStore,
      $ResultsTable,
      RecordedResult,
      $$ResultsTableFilterComposer,
      $$ResultsTableOrderingComposer,
      $$ResultsTableAnnotationComposer,
      $$ResultsTableCreateCompanionBuilder,
      $$ResultsTableUpdateCompanionBuilder,
      (RecordedResult, BaseReferences<_$PhoneStore, $ResultsTable, RecordedResult>),
      RecordedResult,
      PrefetchHooks Function()
    >;
typedef $$PhotosTableCreateCompanionBuilder = PhotosCompanion Function({
  required String id,
  required String courierId,
  required String number,
  required String requestId,
  required Uint8List content,
  required DateTime takenAt,
  Value<bool> isDue,
  Value<String?> refusal,
  Value<int> rowid,
});
typedef $$PhotosTableUpdateCompanionBuilder = PhotosCompanion Function({
  Value<String> id,
  Value<String> courierId,
  Value<String> number,
  Value<String> requestId,
  Value<Uint8List> content,
  Value<DateTime> takenAt,
  Value<bool> isDue,
  Value<String?> refusal,
  Value<int> rowid,
});

class $$PhotosTableFilterComposer extends Composer<_$PhoneStore, $PhotosTable> {
  $$PhotosTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => ColumnFilters(column));

  ColumnFilters<Uint8List> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnFilters(column));

  ColumnFilters<DateTime> get takenAt =>
      $composableBuilder(column: $table.takenAt, builder: (column) => ColumnFilters(column));

  ColumnFilters<bool> get isDue =>
      $composableBuilder(column: $table.isDue, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get refusal =>
      $composableBuilder(column: $table.refusal, builder: (column) => ColumnFilters(column));
}

class $$PhotosTableOrderingComposer extends Composer<_$PhoneStore, $PhotosTable> {
  $$PhotosTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<Uint8List> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get takenAt =>
      $composableBuilder(column: $table.takenAt, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<bool> get isDue =>
      $composableBuilder(column: $table.isDue, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get refusal =>
      $composableBuilder(column: $table.refusal, builder: (column) => ColumnOrderings(column));
}

class $$PhotosTableAnnotationComposer extends Composer<_$PhoneStore, $PhotosTable> {
  $$PhotosTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get id =>
      $composableBuilder(column: $table.id, builder: (column) => column);

  GeneratedColumn<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => column);

  GeneratedColumn<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => column);

  GeneratedColumn<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => column);

  GeneratedColumn<Uint8List> get content =>
      $composableBuilder(column: $table.content, builder: (column) => column);

  GeneratedColumn<DateTime> get takenAt =>
      $composableBuilder(column: $table.takenAt, builder: (column) => column);

  GeneratedColumn<bool> get isDue =>
      $composableBuilder(column: $table.isDue, builder: (column) => column);

  GeneratedColumn<String> get refusal =>
      $composableBuilder(column: $table.refusal, builder: (column) => column);
}

class $$PhotosTableTableManager
    extends
        RootTableManager<
          _$PhoneStore,
          $PhotosTable,
          KeptPhoto,
          $$PhotosTableFilterComposer,
          $$PhotosTableOrderingComposer,
          $$PhotosTableAnnotationComposer,
          $$PhotosTableCreateCompanionBuilder,
          $$PhotosTableUpdateCompanionBuilder,
          (KeptPhoto, BaseReferences<_$PhoneStore, $PhotosTable, KeptPhoto>),
          KeptPhoto,
          PrefetchHooks Function()
        > {
  $$PhotosTableTableManager(_$PhoneStore db, $PhotosTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$PhotosTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$PhotosTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PhotosTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> id = const Value.absent(),
                Value<String> courierId = const Value.absent(),
                Value<String> number = const Value.absent(),
                Value<String> requestId = const Value.absent(),
                Value<Uint8List> content = const Value.absent(),
                Value<DateTime> takenAt = const Value.absent(),
                Value<bool> isDue = const Value.absent(),
                Value<String?> refusal = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PhotosCompanion(
                id: id,
                courierId: courierId,
                number: number,
                requestId: requestId,
                content: content,
                takenAt: takenAt,
                isDue: isDue,
                refusal: refusal,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String id,
                required String courierId,
                required String number,
                required String requestId,
                required Uint8List content,
                required DateTime takenAt,
                Value<bool> isDue = const Value.absent(),
                Value<String?> refusal = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PhotosCompanion.insert(
                id: id,
                courierId: courierId,
                number: number,
                requestId: requestId,
                content: content,
                takenAt: takenAt,
                isDue: isDue,
                refusal: refusal,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$PhotosTable, KeptPhoto>(table),
                  BaseReferences<_$PhoneStore, $PhotosTable, KeptPhoto>(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$PhotosTableProcessedTableManager =
    ProcessedTableManager<
      _$PhoneStore,
      $PhotosTable,
      KeptPhoto,
      $$PhotosTableFilterComposer,
      $$PhotosTableOrderingComposer,
      $$PhotosTableAnnotationComposer,
      $$PhotosTableCreateCompanionBuilder,
      $$PhotosTableUpdateCompanionBuilder,
      (KeptPhoto, BaseReferences<_$PhoneStore, $PhotosTable, KeptPhoto>),
      KeptPhoto,
      PrefetchHooks Function()
    >;
typedef $$ReportsTableCreateCompanionBuilder = ReportsCompanion Function({
  required String requestId,
  required String courierId,
  required CourierReportKind kind,
  required DateTime at,
  Value<String?> number,
  Value<int?> amount,
  Value<String?> place,
  Value<double?> lat,
  Value<double?> lng,
  Value<bool> isSent,
  Value<String?> refusal,
  Value<int> rowid,
});
typedef $$ReportsTableUpdateCompanionBuilder = ReportsCompanion Function({
  Value<String> requestId,
  Value<String> courierId,
  Value<CourierReportKind> kind,
  Value<DateTime> at,
  Value<String?> number,
  Value<int?> amount,
  Value<String?> place,
  Value<double?> lat,
  Value<double?> lng,
  Value<bool> isSent,
  Value<String?> refusal,
  Value<int> rowid,
});

class $$ReportsTableFilterComposer extends Composer<_$PhoneStore, $ReportsTable> {
  $$ReportsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnFilters(column));

  ColumnWithTypeConverterFilters<CourierReportKind, CourierReportKind, String> get kind =>
      $composableBuilder(
        column: $table.kind,
        builder: (column) => ColumnWithTypeConverterFilters(column),
      );

  ColumnFilters<DateTime> get at =>
      $composableBuilder(column: $table.at, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get amount =>
      $composableBuilder(column: $table.amount, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get place =>
      $composableBuilder(column: $table.place, builder: (column) => ColumnFilters(column));

  ColumnFilters<double> get lat =>
      $composableBuilder(column: $table.lat, builder: (column) => ColumnFilters(column));

  ColumnFilters<double> get lng =>
      $composableBuilder(column: $table.lng, builder: (column) => ColumnFilters(column));

  ColumnFilters<bool> get isSent =>
      $composableBuilder(column: $table.isSent, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get refusal =>
      $composableBuilder(column: $table.refusal, builder: (column) => ColumnFilters(column));
}

class $$ReportsTableOrderingComposer extends Composer<_$PhoneStore, $ReportsTable> {
  $$ReportsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<DateTime> get at =>
      $composableBuilder(column: $table.at, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get amount =>
      $composableBuilder(column: $table.amount, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get place =>
      $composableBuilder(column: $table.place, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<double> get lat =>
      $composableBuilder(column: $table.lat, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<double> get lng =>
      $composableBuilder(column: $table.lng, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<bool> get isSent =>
      $composableBuilder(column: $table.isSent, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get refusal =>
      $composableBuilder(column: $table.refusal, builder: (column) => ColumnOrderings(column));
}

class $$ReportsTableAnnotationComposer extends Composer<_$PhoneStore, $ReportsTable> {
  $$ReportsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get requestId =>
      $composableBuilder(column: $table.requestId, builder: (column) => column);

  GeneratedColumn<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => column);

  GeneratedColumnWithTypeConverter<CourierReportKind, String> get kind =>
      $composableBuilder(column: $table.kind, builder: (column) => column);

  GeneratedColumn<DateTime> get at =>
      $composableBuilder(column: $table.at, builder: (column) => column);

  GeneratedColumn<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => column);

  GeneratedColumn<int> get amount =>
      $composableBuilder(column: $table.amount, builder: (column) => column);

  GeneratedColumn<String> get place =>
      $composableBuilder(column: $table.place, builder: (column) => column);

  GeneratedColumn<double> get lat =>
      $composableBuilder(column: $table.lat, builder: (column) => column);

  GeneratedColumn<double> get lng =>
      $composableBuilder(column: $table.lng, builder: (column) => column);

  GeneratedColumn<bool> get isSent =>
      $composableBuilder(column: $table.isSent, builder: (column) => column);

  GeneratedColumn<String> get refusal =>
      $composableBuilder(column: $table.refusal, builder: (column) => column);
}

class $$ReportsTableTableManager
    extends
        RootTableManager<
          _$PhoneStore,
          $ReportsTable,
          KeptReport,
          $$ReportsTableFilterComposer,
          $$ReportsTableOrderingComposer,
          $$ReportsTableAnnotationComposer,
          $$ReportsTableCreateCompanionBuilder,
          $$ReportsTableUpdateCompanionBuilder,
          (KeptReport, BaseReferences<_$PhoneStore, $ReportsTable, KeptReport>),
          KeptReport,
          PrefetchHooks Function()
        > {
  $$ReportsTableTableManager(_$PhoneStore db, $ReportsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$ReportsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$ReportsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$ReportsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> requestId = const Value.absent(),
                Value<String> courierId = const Value.absent(),
                Value<CourierReportKind> kind = const Value.absent(),
                Value<DateTime> at = const Value.absent(),
                Value<String?> number = const Value.absent(),
                Value<int?> amount = const Value.absent(),
                Value<String?> place = const Value.absent(),
                Value<double?> lat = const Value.absent(),
                Value<double?> lng = const Value.absent(),
                Value<bool> isSent = const Value.absent(),
                Value<String?> refusal = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ReportsCompanion(
                requestId: requestId,
                courierId: courierId,
                kind: kind,
                at: at,
                number: number,
                amount: amount,
                place: place,
                lat: lat,
                lng: lng,
                isSent: isSent,
                refusal: refusal,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String requestId,
                required String courierId,
                required CourierReportKind kind,
                required DateTime at,
                Value<String?> number = const Value.absent(),
                Value<int?> amount = const Value.absent(),
                Value<String?> place = const Value.absent(),
                Value<double?> lat = const Value.absent(),
                Value<double?> lng = const Value.absent(),
                Value<bool> isSent = const Value.absent(),
                Value<String?> refusal = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ReportsCompanion.insert(
                requestId: requestId,
                courierId: courierId,
                kind: kind,
                at: at,
                number: number,
                amount: amount,
                place: place,
                lat: lat,
                lng: lng,
                isSent: isSent,
                refusal: refusal,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ReportsTable, KeptReport>(table),
                  BaseReferences<_$PhoneStore, $ReportsTable, KeptReport>(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ReportsTableProcessedTableManager =
    ProcessedTableManager<
      _$PhoneStore,
      $ReportsTable,
      KeptReport,
      $$ReportsTableFilterComposer,
      $$ReportsTableOrderingComposer,
      $$ReportsTableAnnotationComposer,
      $$ReportsTableCreateCompanionBuilder,
      $$ReportsTableUpdateCompanionBuilder,
      (KeptReport, BaseReferences<_$PhoneStore, $ReportsTable, KeptReport>),
      KeptReport,
      PrefetchHooks Function()
    >;
typedef $$ApprovalsTableCreateCompanionBuilder = ApprovalsCompanion Function({
  required String courierId,
  required String number,
  required int amount,
  Value<String?> back,
  required String code,
  Value<int> rowid,
});
typedef $$ApprovalsTableUpdateCompanionBuilder = ApprovalsCompanion Function({
  Value<String> courierId,
  Value<String> number,
  Value<int> amount,
  Value<String?> back,
  Value<String> code,
  Value<int> rowid,
});

class $$ApprovalsTableFilterComposer extends Composer<_$PhoneStore, $ApprovalsTable> {
  $$ApprovalsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnFilters(column));

  ColumnFilters<int> get amount =>
      $composableBuilder(column: $table.amount, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get back =>
      $composableBuilder(column: $table.back, builder: (column) => ColumnFilters(column));

  ColumnFilters<String> get code =>
      $composableBuilder(column: $table.code, builder: (column) => ColumnFilters(column));
}

class $$ApprovalsTableOrderingComposer extends Composer<_$PhoneStore, $ApprovalsTable> {
  $$ApprovalsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<int> get amount =>
      $composableBuilder(column: $table.amount, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get back =>
      $composableBuilder(column: $table.back, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get code =>
      $composableBuilder(column: $table.code, builder: (column) => ColumnOrderings(column));
}

class $$ApprovalsTableAnnotationComposer extends Composer<_$PhoneStore, $ApprovalsTable> {
  $$ApprovalsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => column);

  GeneratedColumn<String> get number =>
      $composableBuilder(column: $table.number, builder: (column) => column);

  GeneratedColumn<int> get amount =>
      $composableBuilder(column: $table.amount, builder: (column) => column);

  GeneratedColumn<String> get back =>
      $composableBuilder(column: $table.back, builder: (column) => column);

  GeneratedColumn<String> get code =>
      $composableBuilder(column: $table.code, builder: (column) => column);
}

class $$ApprovalsTableTableManager
    extends
        RootTableManager<
          _$PhoneStore,
          $ApprovalsTable,
          HeardApproval,
          $$ApprovalsTableFilterComposer,
          $$ApprovalsTableOrderingComposer,
          $$ApprovalsTableAnnotationComposer,
          $$ApprovalsTableCreateCompanionBuilder,
          $$ApprovalsTableUpdateCompanionBuilder,
          (HeardApproval, BaseReferences<_$PhoneStore, $ApprovalsTable, HeardApproval>),
          HeardApproval,
          PrefetchHooks Function()
        > {
  $$ApprovalsTableTableManager(_$PhoneStore db, $ApprovalsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$ApprovalsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$ApprovalsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$ApprovalsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> courierId = const Value.absent(),
                Value<String> number = const Value.absent(),
                Value<int> amount = const Value.absent(),
                Value<String?> back = const Value.absent(),
                Value<String> code = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => ApprovalsCompanion(
                courierId: courierId,
                number: number,
                amount: amount,
                back: back,
                code: code,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String courierId,
                required String number,
                required int amount,
                Value<String?> back = const Value.absent(),
                required String code,
                Value<int> rowid = const Value.absent(),
              }) => ApprovalsCompanion.insert(
                courierId: courierId,
                number: number,
                amount: amount,
                back: back,
                code: code,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ApprovalsTable, HeardApproval>(table),
                  BaseReferences<_$PhoneStore, $ApprovalsTable, HeardApproval>(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ApprovalsTableProcessedTableManager =
    ProcessedTableManager<
      _$PhoneStore,
      $ApprovalsTable,
      HeardApproval,
      $$ApprovalsTableFilterComposer,
      $$ApprovalsTableOrderingComposer,
      $$ApprovalsTableAnnotationComposer,
      $$ApprovalsTableCreateCompanionBuilder,
      $$ApprovalsTableUpdateCompanionBuilder,
      (HeardApproval, BaseReferences<_$PhoneStore, $ApprovalsTable, HeardApproval>),
      HeardApproval,
      PrefetchHooks Function()
    >;
typedef $$ListsTableCreateCompanionBuilder = ListsCompanion Function({
  required String courierId,
  required KeptList name,
  required String content,
  Value<int> rowid,
});
typedef $$ListsTableUpdateCompanionBuilder = ListsCompanion Function({
  Value<String> courierId,
  Value<KeptList> name,
  Value<String> content,
  Value<int> rowid,
});

class $$ListsTableFilterComposer extends Composer<_$PhoneStore, $ListsTable> {
  $$ListsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnFilters(column));

  ColumnWithTypeConverterFilters<KeptList, KeptList, String> get name => $composableBuilder(
    column: $table.name,
    builder: (column) => ColumnWithTypeConverterFilters(column),
  );

  ColumnFilters<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnFilters(column));
}

class $$ListsTableOrderingComposer extends Composer<_$PhoneStore, $ListsTable> {
  $$ListsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get name =>
      $composableBuilder(column: $table.name, builder: (column) => ColumnOrderings(column));

  ColumnOrderings<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => ColumnOrderings(column));
}

class $$ListsTableAnnotationComposer extends Composer<_$PhoneStore, $ListsTable> {
  $$ListsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get courierId =>
      $composableBuilder(column: $table.courierId, builder: (column) => column);

  GeneratedColumnWithTypeConverter<KeptList, String> get name =>
      $composableBuilder(column: $table.name, builder: (column) => column);

  GeneratedColumn<String> get content =>
      $composableBuilder(column: $table.content, builder: (column) => column);
}

class $$ListsTableTableManager
    extends
        RootTableManager<
          _$PhoneStore,
          $ListsTable,
          KeptContent,
          $$ListsTableFilterComposer,
          $$ListsTableOrderingComposer,
          $$ListsTableAnnotationComposer,
          $$ListsTableCreateCompanionBuilder,
          $$ListsTableUpdateCompanionBuilder,
          (KeptContent, BaseReferences<_$PhoneStore, $ListsTable, KeptContent>),
          KeptContent,
          PrefetchHooks Function()
        > {
  $$ListsTableTableManager(_$PhoneStore db, $ListsTable table)
    : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () => $$ListsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () => $$ListsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () => $$ListsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback: ({
            Value<String> courierId = const Value.absent(),
            Value<KeptList> name = const Value.absent(),
            Value<String> content = const Value.absent(),
            Value<int> rowid = const Value.absent(),
          }) => ListsCompanion(courierId: courierId, name: name, content: content, rowid: rowid),
          createCompanionCallback:
              ({
                required String courierId,
                required KeptList name,
                required String content,
                Value<int> rowid = const Value.absent(),
              }) => ListsCompanion.insert(
                courierId: courierId,
                name: name,
                content: content,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$ListsTable, KeptContent>(table),
                  BaseReferences<_$PhoneStore, $ListsTable, KeptContent>(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$ListsTableProcessedTableManager =
    ProcessedTableManager<
      _$PhoneStore,
      $ListsTable,
      KeptContent,
      $$ListsTableFilterComposer,
      $$ListsTableOrderingComposer,
      $$ListsTableAnnotationComposer,
      $$ListsTableCreateCompanionBuilder,
      $$ListsTableUpdateCompanionBuilder,
      (KeptContent, BaseReferences<_$PhoneStore, $ListsTable, KeptContent>),
      KeptContent,
      PrefetchHooks Function()
    >;

class $PhoneStoreManager {
  final _$PhoneStore _db;
  $PhoneStoreManager(this._db);
  $$AccountsTableTableManager get accounts => $$AccountsTableTableManager(_db, _db.accounts);
  $$DaysTableTableManager get days => $$DaysTableTableManager(_db, _db.days);
  $$ResultsTableTableManager get results => $$ResultsTableTableManager(_db, _db.results);
  $$PhotosTableTableManager get photos => $$PhotosTableTableManager(_db, _db.photos);
  $$ReportsTableTableManager get reports => $$ReportsTableTableManager(_db, _db.reports);
  $$ApprovalsTableTableManager get approvals => $$ApprovalsTableTableManager(_db, _db.approvals);
  $$ListsTableTableManager get lists => $$ListsTableTableManager(_db, _db.lists);
}
