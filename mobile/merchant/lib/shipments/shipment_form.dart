import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

import '../shop/shop_data.dart';

/// ما يقصده من كتب «45» في خانة مبلغ. null لمبلغ مكتوب كاملاً
int? likelyOf(int? typed) =>
    typed != null && typed > 0 && typed < leastAmount ? typed * leastAmount : null;

/// ما يُكتب عن شحنة، للجديدة وللتعديل. يقول ما ينقصه قبل الإرسال، والسيرفر يفحصه بنفسه أيضاً
class ShipmentForm {
  ShipmentForm({this._storeId, required this.allowOpen});

  ShipmentForm.of(OwnShipment shipment, List<OwnArea> areas)
    : _storeId = shipment.storeId,
      allowOpen = shipment.allowOpen {
    fragile = shipment.fragile;
    parcelSize = shipment.parcelSize;
    goods = shipment.goods;
    phone.text = shipment.recipientPhone;
    name.text = shipment.recipientName ?? '';
    area = areas.where((one) => one.id == shipment.areaId).firstOrNull;
    address.text = shipment.address;
    phone2.text = shipment.recipientPhone2 ?? '';
    _total = shipment.codAmount;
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
    goods = [
      for (final line in fields['goods'] as List<dynamic>? ?? const [])
        OwnShipmentGood.fromJson({'name': 'بضاعة', ...line as Map<String, dynamic>}),
    ];
    phone.text = fields['recipientPhone'] as String;
    name.text = fields['recipientName'] as String;
    area = areas.where((one) => one.id == fields['areaId']).firstOrNull;
    address.text = fields['address'] as String;
    phone2.text = fields['recipientPhone2'] as String? ?? '';
    _total = fields['codAmount'] as int?;
    value.text = amountOf('declaredValue');
    pieces.text = '${fields['pieces']}';
    description.text = fields['description'] as String? ?? '';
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

  /// من بضاعته المحفوظة. معها يكتب السيرفر وصف الطرد منها، فلا تُكتب بيده
  List<OwnShipmentGood> goods = const [];

  /// الزبون دفع للتاجر من قبل، فلا نأخذ منه شيئاً
  bool isPrepaid = false;

  /// كتب ثمن بضاعته وحده، فنزيد عليه أجرة [fee]
  bool addsFee = false;

  /// أجرة وجهته الآن. فارغة حتى تصل من السيرفر، ولمن لا يراها
  int? fee;
  int? channelId;
  bool fragile = false;
  ParcelSize? parcelSize;
  OwnArea? _area;

  int? get storeId => _storeId;
  set storeId(int? id) {
    if (id == _storeId) return;
    channelId = null;
    fee = null;
    _storeId = id;
  }

  OwnArea? get area => _area;
  set area(OwnArea? next) {
    // أجرة وجهة سابقة لا تدخل في مبلغ وجهة أخرى
    if (_area?.id != next?.id) fee = null;
    _area = next;
    if (next != null) _governorate = next.governorate;
  }

  Governorate? _governorate;

  /// يختارها أولاً، فتضيق قائمة المناطق
  Governorate? get governorate => _governorate;
  set governorate(Governorate? next) {
    if (_area != null && _area!.governorate != next) area = null;
    _governorate = next;
  }

  /// مبلغ محفوظ: يدخل فيه كل شيء، فلا أجرة تُزاد عليه
  set _total(int? amount) {
    addsFee = false;
    isPrepaid = amount == 0;
    this.amount.text = amount == null || amount == 0 ? '' : formatNumber(amount);
  }

  /// القالب يصف البضاعة فقط، ولا يحمل بيانات زبون أو وصل.
  void applyTemplate(OwnOrderTemplate template, {int? fee}) {
    if (template.storeId != storeId) throw StateError('النموذج لمتجر آخر');
    if (template.addsFee && (fee == null || area == null)) {
      throw StateError('تحتاج أجرة التوصيل الحالية');
    }
    _total = template.codAmount;
    if (template.addsFee) {
      this.fee = fee;
      isPrepaid = false;
      addsFee = true;
      amount.text = formatNumber(template.codAmount);
    }
    value.clear();
    goods = const [];
    description.text = template.description ?? '';
    pieces.text = template.pieces.toString();
    parcelSize = template.parcelSize;
    fragile = template.fragile;
    channelId = template.channelId;
  }

  /// يغيّر البضاعة، ومجموعها يملأ المبلغ ما لم يكتب التاجر غيره. ومن لا يرى الأجرة يكتب
  /// المبلغ كله، والمجموع بلا توصيل، فلا نكتبه له
  void changeGoods(List<OwnShipmentGood> next, List<OwnGood> known, {required bool fillsAmount}) {
    final before = goodsSum(goods, known) ?? 0;
    final after = goodsSum(next, known) ?? 0;
    goods = next;
    if (!fillsAmount || isPrepaid) return;
    final written = _typed ?? 0;
    final isEmpty = written == 0;
    // حُفظ من قبل مجموعاً ومعه أجرته
    final isWithFee = !addsFee && before > 0 && fee != null && written == before + fee!;
    if (!isEmpty && !isWithFee && written != before) return;
    amount.text = after == 0 ? '' : formatNumber(after);
    if (isEmpty || isWithFee) addsFee = true;
  }

  bool allowOpen;

  /// بيانات الزبون بعد الموافقة، والهاتف الذي هي له. أكثر من واحد إذا اختلف الاسم أو العنوان
  List<CustomerAddress>? known;
  String? _knownPhone;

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
    _total = message.codAmount;
    _filled.clear();
    _isAreaFilled = false;
    dropOldCustomer();
  }

  int? get _typed => int.tryParse(digitsOf(amount.text));

  /// ما يأخذه المندوب من الزبون. فارغ حتى يُكتب، وحتى تُعرف الأجرة إذا كانت تُزاد عليه
  int? get codAmount => switch (_typed) {
    _ when isPrepaid => 0,
    final typed? when addsFee => fee == null ? null : typed + fee!,
    final typed => typed,
  };
  int? get _declaredValue => int.tryParse(digitsOf(value.text));

  bool get needsValue => codAmount == 0 || (codAmount ?? 0) > valueNeededAbove;

  /// «45» يقصد به صاحبه 45,000
  int? get likelyAmount => isPrepaid ? null : likelyOf(_typed);

  /// كتب فيه شيئاً يضيع إذا بدأ غيره
  bool get isStarted => [phone, name, address, amount].any((field) => field.text.trim().isNotEmpty);

  /// كل ما يغيّره بيده كما هو الآن، ولو لم يكتمل. يُقارن بما كان عند فتح الشاشة
  String get written => [
    for (final field in _fields) field.text.trim(),
    for (final line in goods) '${line.goodId}×${line.count}',
    ...[isPrepaid, addsFee, fragile, allowOpen, parcelSize, area?.id, governorate],
  ].join('\n');

  bool get isPhoneReady => isMobile(phone.text);

  /// null أثناء الكتابة ما دام ما كُتب صحيحاً حتى الآن
  String? get phoneProblem {
    final typed = phone.text;
    final isRightSoFar = '07'.startsWith(typed) || (typed.startsWith('07') && typed.length <= 11);
    return isRightSoFar ? null : 'الهاتف 11 رقماً ويبدأ بـ07';
  }

  /// ما ينقص كل خانة، باسمها في السيرفر، وبترتيبها في الشاشة
  Map<String, String> get problems {
    final value = _declaredValue;
    return {
      if (!isPhoneReady) 'recipientPhone': 'اكتب 11 رقماً تبدأ بـ07',
      if (name.text.trim().length < 2) 'recipientName': 'اكتب اسم الزبون',
      if (area == null) 'areaId': 'اختر المنطقة من القائمة',
      if (address.text.trim().length < 3) 'address': 'اكتب أقرب نقطة دالة',
      'codAmount': ?codProblem,
      if (needsValue && value == null)
        'declaredValue': 'اكتب قيمة البضاعة'
      else if (value != null && (value == 0 || value < (codAmount ?? 0) || value % cashStep != 0))
        'declaredValue': 'قيمة البضاعة لا تقل عن المبلغ، ومن مضاعفات $cashStep',
      if ((int.tryParse(pieces.text) ?? 0) < 1) 'pieces': 'اكتب عدد القطع',
      if (phone2.text.isNotEmpty && !isMobile(phone2.text))
        'recipientPhone2': 'اكتب 11 رقماً تبدأ بـ07',
    };
  }

  /// ما ينقص المبلغ من الزبون وحده
  String? get codProblem => switch (codAmount) {
    _ when isPrepaid => null,
    _ when _typed == null => 'اكتب المبلغ',
    _ when likelyAmount != null => 'اكتب المبلغ كاملاً',
    // الأجرة لم تصل بعد، أو لا تصل بلا إنترنت
    null => area == null ? 'اختر المنطقة لنزيد أجرتها' : 'لا نعرف الأجرة الآن. اكتب المبلغ معها',
    final amount when amount % cashStep != 0 => 'المبلغ من مضاعفات $cashStep',
    _ => null,
  };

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
    'description': goods.isEmpty ? description.text : null,
    'goods': [
      for (final line in goods) {'goodId': line.goodId, 'count': line.count},
    ],
    'notes': notes.text,
    'allowOpen': allowOpen,
  };

  void dispose() {
    for (final field in _fields) {
      field.dispose();
    }
  }

  List<TextEditingController> get _fields => [
    ...[phone, name, address, phone2, amount, value],
    ...[pieces, description, notes, reference],
  ];
}

bool isMobile(String phone) => RegExp(r'^07\d{9}$').hasMatch(phone);
