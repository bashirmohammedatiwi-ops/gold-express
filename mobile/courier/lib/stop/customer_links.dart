import 'package:dahab_kit/dahab_kit.dart';

import '../reach.dart';

/// على موقعه إذا أرسله من صفحته، وإلا بحث بعنوانه المكتوب
Uri mapTo(CourierStop stop) => mapSearch(switch (stop.customerPlace) {
  CourierStopCustomerPlace(:final lat, :final lng) => '$lat,$lng',
  null => [stop.address, ?stop.areaName, stop.governorate.label].join('، '),
});

/// محادثة معه، وفيها رابط صفحته جاهز للإرسال
Uri whatsAppTo(CourierStop stop) => whatsAppChat(
  stop.phone,
  text:
      'مرحباً، معك مندوب ذهب اكسبرس، ومعي طلبك من ${stop.storeName ?? stop.merchantName}.\n'
      'أرسل موقعك أو غيّر موعدك من هنا: ${stop.trackingUrl}',
);
