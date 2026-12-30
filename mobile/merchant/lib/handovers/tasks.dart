import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// الكشف كما يراه التاجر: ما خرج من يده، وما عاد إليه
extension KindTitle on HandoverKind {
  String get title => this == HandoverKind.pickup ? 'ما أخذه المندوب' : 'رواجع';
}

/// كشف الاستلام لا يحمل معرّف المتجر. نطابق الاسم كما تفعل البوابة،
/// وعند تشابه الأسماء لا نطلب مندوباً ثانياً قبل مراجعة الكشوف.
List<OwnHandoverRow> countsAt(OwnHandoverWork work, OwnPickupPlace place) => [
  for (final row in work.confirms)
    if (row.kind == HandoverKind.pickup && row.storeName == place.storeName) row,
];

bool readyForPickup(OwnHandoverWork work, OwnPickupPlace place) =>
    place.ready > 0 &&
    place.unprinted == 0 &&
    place.pickup == null &&
    countsAt(work, place).isEmpty;

/// تطابق عداد «جاهز للنقل» في البوابة، والموقع كله يجهز معاً.
int readyToMove(OwnHandoverWork work) => work.places
    .where((place) => readyForPickup(work, place))
    .fold<int>(0, (sum, place) => sum + place.ready);

/// عمل واحد ينتظر يده الآن، بترتيب الوقت: من يقف عند الباب أولاً
class HandoverTask {
  const HandoverTask({
    required this.icon,
    required this.name,
    this.count,
    required this.detail,
    required this.action,
    required this.path,
  });

  final IconData icon;
  final String name;

  /// كم طرداً فيه، إذا كان عددها هو ما يُعرف به
  final int? count;
  final String detail;
  final String action;
  final String path;

  /// كله في سطر واحد
  String get title => count == null ? name : '$name: ${formatNumber(count!)}';
}

List<HandoverTask> tasksIn(OwnHandoverWork work) => [
  for (final one in work.confirms)
    if (one.kind == HandoverKind.pickup)
      HandoverTask(
        icon: LucideIcons.bike,
        name: 'المندوب وصل',
        detail: ['عدّ ${one.courierName}: ${formatNumber(one.count)}', ?one.storeName].join('، '),
        action: 'أكد العدد',
        path: '/handovers/${one.id}',
      ),
  for (final one in work.confirms)
    if (one.kind != HandoverKind.pickup)
      HandoverTask(
        icon: LucideIcons.packageOpen,
        name: 'رواجع',
        count: one.count,
        detail: [
          switch (one.courierName) {
            final courier? => 'مع المندوب $courier',
            null => 'تستلمها من الفرع',
          },
          ?one.storeName,
        ].join('، '),
        action: 'استلمها',
        path: '/handovers/${one.id}',
      ),
  for (final place in work.places)
    if (place.ready > 0 && place.pickup == null)
      HandoverTask(
        icon: LucideIcons.printer,
        name: 'جاهزة للاستلام',
        count: place.ready,
        detail: [
          countsAt(work, place).isEmpty ? 'اطبعها واطلب المندوب' : 'راجع عدّ المندوب أولاً',
          ?place.storeName,
        ].join('، '),
        action: 'جهّزها',
        path: place.storeId == null ? '/batch?store=account' : batchPath(place.storeId),
      ),
];

/// أماكن طُلب لها مندوب ولم يصل بعد
List<OwnPickupPlace> awaitingIn(OwnHandoverWork work) =>
    work.places.where((place) => place.pickup != null).toList();

String batchPath(int? storeId) => storeId == null ? '/batch' : '/batch?store=$storeId';

/// «غداً صباحاً، مع علي حميد»
String pickupText(OwnPickup pickup) => switch (pickup) {
  OwnPickup(isOnWay: true, :final courierName?) => '$courierName في الطريق إليك',
  OwnPickup(isLate: true) => 'تأخر عن موعده: ${pickup.when}',
  _ => ['المندوب يأتيك ${pickup.when}', ?pickup.courierName].join('، '),
};
