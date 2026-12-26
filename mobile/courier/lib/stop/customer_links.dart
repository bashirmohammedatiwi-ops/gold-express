import 'package:dahab_kit/dahab_kit.dart';

const _iraq = '964';

/// على موقعه إذا أرسله من صفحته، وإلا بحث بعنوانه المكتوب
Uri mapTo(CourierStop stop) => Uri.https('www.google.com', '/maps/search/', {
  'api': '1',
  'query': switch (stop.customerPlace) {
    CourierStopCustomerPlace(:final lat, :final lng) => '$lat,$lng',
    null => [stop.address, ?stop.areaName, stop.governorate.label].join('، '),
  },
});

/// محادثة معه، وفيها رابط صفحته جاهز للإرسال
Uri whatsAppTo(CourierStop stop) => Uri.https('wa.me', '/$_iraq${stop.phone.substring(1)}', {
  'text':
      'مرحباً، معك مندوب ذهب اكسبرس، ومعي طلبك من ${stop.storeName ?? stop.merchantName}.\n'
      'أرسل موقعك أو غيّر موعدك من هنا: ${stop.trackingUrl}',
});
