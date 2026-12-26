import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// الكشف كما يراه التاجر: ما خرج من يده، وما عاد إليه
extension KindTitle on HandoverKind {
  String get title => this == HandoverKind.pickup ? 'ما أخذه المندوب' : 'رواجع';
}

/// عمل واحد ينتظر يده الآن، بترتيب الوقت: من يقف عند الباب أولاً
class HandoverTask {
  const HandoverTask({
    required this.icon,
    required this.title,
    required this.detail,
    required this.action,
    required this.path,
  });

  final IconData icon;
  final String title;
  final String detail;
  final String action;
  final String path;
}

List<HandoverTask> tasksIn(OwnHandoverWork work) => [
  for (final one in work.confirms)
    if (one.kind == HandoverKind.pickup)
      HandoverTask(
        icon: LucideIcons.bike,
        title: 'المندوب وصل',
        detail: ['عدّ ${one.courierName}: ${formatNumber(one.count)}', ?one.storeName].join('، '),
        action: 'أكد العدد',
        path: '/handovers/${one.id}',
      ),
  for (final one in work.confirms)
    if (one.kind != HandoverKind.pickup)
      HandoverTask(
        icon: LucideIcons.packageOpen,
        title: 'رواجع: ${formatNumber(one.count)}',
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
        title: 'جاهزة للاستلام: ${formatNumber(place.ready)}',
        detail: ['اطبعها واطلب المندوب', ?place.storeName].join('، '),
        action: 'جهّزها',
        path: batchPath(place),
      ),
];

/// أماكن طُلب لها مندوب ولم يصل بعد
List<OwnPickupPlace> awaitingIn(OwnHandoverWork work) =>
    work.places.where((place) => place.pickup != null).toList();

String batchPath(OwnPickupPlace place) =>
    place.storeId == null ? '/batch' : '/batch?store=${place.storeId}';

/// «غداً صباحاً، مع علي حميد»
String pickupText(OwnPickup pickup) => switch (pickup) {
  OwnPickup(isOnWay: true, :final courierName?) => '$courierName في الطريق إليك',
  OwnPickup(isLate: true) => 'تأخر عن موعده: ${pickup.when}',
  _ => ['المندوب يأتيك ${pickup.when}', ?pickup.courierName].join('، '),
};
