import 'package:dahab_kit/dahab_kit.dart';

/// الكشف كما يراه التاجر: ما خرج من يده، وما عاد إليه
extension KindTitle on HandoverKind {
  String get title => this == HandoverKind.pickup ? 'سلّمت' : 'رواجع';
}

/// كشف الاستلام لا يحمل معرّف المتجر. نطابق الاسم كما تفعل البوابة،
/// وعند تشابه الأسماء لا نطلب مندوباً ثانياً قبل مراجعة الكشوف.
List<OwnHandoverRow> countsAt(OwnHandoverWork work, OwnPickupPlace place) => [
  for (final row in work.confirms)
    if (row.kind == HandoverKind.pickup && row.storeName == place.storeName) row,
];

/// الرابط الذي يفتح «للمندوب» على هذا المكان
String handPath(int? storeId) => '/hand?store=${storeId ?? 'account'}';

/// «غداً صباحاً، مع علي حميد»
String pickupText(OwnPickup pickup) => switch (pickup) {
  OwnPickup(isOnWay: true, :final courierName?) => '$courierName في الطريق إليك',
  OwnPickup(isLate: true) => 'تأخر عن موعده: ${pickup.when}',
  _ => ['المندوب يأتيك ${pickup.when}', ?pickup.courierName].join('، '),
};
