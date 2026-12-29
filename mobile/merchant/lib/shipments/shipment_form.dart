import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// ما يُكتب عن شحنة، للجديدة وللتعديل. يقول ما ينقصه قبل الإرسال، والسيرفر يفحصه بنفسه أيضاً
class ShipmentForm {
  ShipmentForm({int? storeId, required this.allowOpen}) : _storeId = storeId;

  ShipmentForm.of(OwnShipment shipment, List<OwnArea> areas)
    : _storeId = shipment.storeId,
      allowOpen = shipment.allowOpen {
    fragile = shipment.fragile;
    parcelSize = shipment.parcelSize;
    phone.text = shipment.recipientPhone;
    name.text = shipment.recipientName ?? '';
    area = areas.where((one) => one.id == shipment.areaId).firstOrNull;
    address.text = shipment.address;
    phone2.text = shipment.recipientPhone2 ?? '';
    amount.text = formatNumber(shipment.codAmount);
    value.text = shipment.declaredValue == null ? '' : formatNumber(shipment.declaredValue!);
    pieces.text = '${shipment.pieces}';
    description.text = shipment.description ?? '';
    notes.text = shipment.notes ?? '';
    reference.text = shipment.reference ?? '';
  }

  /// ما كُتب ولم يصل، كما أخرجه [toJson]
  ShipmentForm.kept(Json fields, List<OwnArea> areas)
    : _storeId = fields['storeId'] as int?,
      allowOpen = fields['allowOpen'] as bool {
    String amountOf(String key) => fields[key] == null ? '' : formatNumber(fields[key] as int);
    fragile = fields['fragile'] as bool? ?? false;
    if (fields['parcelSize'] case final String size) parcelSize = ParcelSize.of(size);
    channelId = fields['channelId'] as int?;
    phone.text = fields['recipientPhone'] as String;
    name.text = fields['recipientName'] as String;
    area = areas.where((one) => one.id == fields['areaId']).firstOrNull;
    address.text = fields['address'] as String;
    phone2.text = fields['recipientPhone2'] as String? ?? '';
    amount.text = amountOf('codAmount');
    value.text = amountOf('declaredValue');
    pieces.text = '${fields['pieces']}';
    description.text = fields['description'] as String;
    notes.text = fields['notes'] as String;
    reference.text = fields['reference'] as String;
  }

  final phone = TextEditingController();
  final name = TextEditingController();
  final address = TextEditingController();
  final phone2 = TextEditingController();
  final amount = TextEditingController();

  /// قيمة البضاعة، وعليها يُحسب التعويض
  final value = TextEditingController();
  final pieces = TextEditingController(text: '1');
  final description = TextEditingController();
  final notes = TextEditingController();
  final reference = TextEditingController();
  int? _storeId;
  int? channelId;
  bool fragile = false;
  ParcelSize? parcelSize;
  OwnArea? _area;
  int? _withFee;

  int? get storeId => _storeId;
  set storeId(int? id) {
    if (id == _storeId) return;
    channelId = null;
    _dropQuote();
    _storeId = id;
  }

  OwnArea? get area => _area;
  set area(OwnArea? next) {
    if (_area?.id != next?.id) _dropQuote();
    _area = next;
  }

  /// لا تبقى أجرة الوجهة السابقة ضمن المبلغ بعد تغيير المتجر أو المنطقة.
  void _dropQuote() {
    if (_withFee != null && codAmount == _withFee) amount.clear();
    _withFee = null;
  }

  /// القالب يصف البضاعة فقط، ولا يحمل بيانات زبون أو وصل.
  void applyTemplate(OwnOrderTemplate template, {int? fee}) {
    if (template.storeId != storeId) throw StateError('النموذج لمتجر آخر');
    if (template.addsFee && (fee == null || area == null)) {
      throw StateError('تحتاج أجرة التوصيل الحالية');
    }
    final total = template.codAmount + (template.addsFee ? fee! : 0);
    _withFee = template.addsFee ? total : null;
    amount.text = formatNumber(total);
    value.clear();
    description.text = template.description ?? '';
    pieces.text = template.pieces.toString();
    parcelSize = template.parcelSize;
    fragile = template.fragile;
    channelId = template.channelId;
  }

  bool allowOpen;

  /// بيانات الزبون بعد الموافقة، والهاتف الذي هي له. أكثر من واحد إذا اختلف الاسم أو العنوان
  List<CustomerAddress>? known;
  String? _knownPhone;

  bool get hasCustomer =>
      area != null || name.text.trim().isNotEmpty || address.text.trim().isNotEmpty;

  /// ما امتلأ من [used] وحده
  CustomerAddress? used;
  final _filled = <TextEditingController>[];
  bool _isAreaFilled = false;

  void know(List<CustomerAddress> addresses, List<OwnArea> areas) {
    known = addresses;
    _knownPhone = phone.text;
    if (addresses case [final only]) fill(only, areas);
  }

  /// ما كتبه الموظف بيده لا يتغير
  void fill(CustomerAddress found, List<OwnArea> areas) {
    dropFilled();
    used = found;
    for (final (field, value) in [
      (name, found.name),
      (address, found.address),
      (phone2, found.phone2),
    ]) {
      if (value == null || field.text.trim().isNotEmpty) continue;
      field.text = value;
      _filled.add(field);
    }
    if (area == null) {
      area = areas.where((one) => one.id == found.areaId).firstOrNull;
      _isAreaFilled = area != null;
    }
  }

  /// رقم آخر يعني زبوناً آخر، فيُمسح ما امتلأ للأول ولو عُدّل بعدها
  void dropOldCustomer() {
    if (_knownPhone == phone.text) return;
    dropFilled();
    known = null;
  }

  void dropFilled() {
    for (final field in _filled) {
      field.clear();
    }
    _filled.clear();
    if (_isAreaFilled) area = null;
    _isAreaFilled = false;
    used = null;
  }

  /// ما وُجد في الرسالة، وما لم يوجد يبقى فارغاً ليكتبه الموظف
  void read(MessageReading message, List<OwnArea> areas) {
    phone.text = message.phone ?? '';
    phone2.text = message.phone2 ?? '';
    name.text = message.name ?? '';
    address.text = message.landmark ?? '';
    area = areas.where((one) => one.id == message.areaId).firstOrNull;
    amount.text = message.codAmount == null ? '' : formatNumber(message.codAmount!);
    _filled.clear();
    _isAreaFilled = false;
    dropOldCustomer();
  }

  int? get codAmount => int.tryParse(digitsOf(amount.text));
  int? get _declaredValue => int.tryParse(digitsOf(value.text));

  bool get needsValue => codAmount == 0 || (codAmount ?? 0) > valueNeededAbove;

  /// «45» يقصد به صاحبه 45,000
  int? get likelyAmount => switch (codAmount) {
    final typed? when typed > 0 && typed < leastAmount => typed * leastAmount,
    _ => null,
  };

  bool get isPhoneReady => isMobile(phone.text);

  /// null أثناء الكتابة ما دام ما كُتب صحيحاً حتى الآن
  String? get phoneProblem {
    final typed = phone.text;
    final isRightSoFar = '07'.startsWith(typed) || (typed.startsWith('07') && typed.length <= 11);
    return isRightSoFar ? null : 'الهاتف 11 رقماً ويبدأ بـ07';
  }

  String? get customerProblem => switch (null) {
    _ when name.text.trim().length < 2 => 'اكتب اسم الزبون',
    _ when area == null => 'اختر المنطقة من القائمة',
    _ when address.text.trim().length < 3 => 'اكتب أقرب نقطة دالة',
    _ when phone2.text.isNotEmpty && !isMobile(phone2.text) => 'الرقم البديل 11 رقماً ويبدأ بـ07',
    _ => null,
  };

  /// ما ينقص المبلغ من الزبون وحده
  String? get codProblem => switch (codAmount) {
    null => 'اكتب المبلغ، أو 0 للمدفوعة',
    _ when likelyAmount != null => 'اكتب المبلغ كاملاً',
    final amount when amount % cashStep != 0 => 'المبلغ من مضاعفات $cashStep',
    _ => null,
  };

  String? get amountProblem {
    final amount = codAmount ?? 0;
    final value = _declaredValue;
    return switch (null) {
      _ when codProblem != null => codProblem,
      _ when needsValue && value == null => 'اكتب قيمة البضاعة',
      _ when value != null && (value == 0 || value < amount || value % cashStep != 0) =>
        'قيمة البضاعة لا تقل عن المبلغ، ومن مضاعفات $cashStep',
      _ when (int.tryParse(pieces.text) ?? 0) < 1 => 'اكتب عدد القطع',
      _ => null,
    };
  }

  Map<String, Object?> toJson({bool creating = false}) => {
    if (creating && channelId != null) 'channelId': channelId,
    'fragile': fragile,
    if (parcelSize != ParcelSize.unknown) 'parcelSize': parcelSize?.code,
    'storeId': storeId,
    'reference': reference.text,
    'recipientName': name.text,
    'recipientPhone': phone.text,
    'recipientPhone2': phone2.text.isEmpty ? null : phone2.text,
    'governorate': area!.governorate.code,
    'areaId': area!.id,
    'address': address.text,
    'codAmount': codAmount,
    'declaredValue': _declaredValue,
    'pieces': int.parse(pieces.text),
    'description': description.text,
    'notes': notes.text,
    'allowOpen': allowOpen,
  };

  void dispose() {
    for (final field in [
      ...[phone, name, address, phone2, amount, value],
      ...[pieces, description, notes, reference],
    ]) {
      field.dispose();
    }
  }
}

bool isMobile(String phone) => RegExp(r'^07\d{9}$').hasMatch(phone);
