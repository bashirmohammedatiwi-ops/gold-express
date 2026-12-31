import 'package:dahab_kit/dahab_kit.dart';

import '../day/work_day.dart';

/// رقم قديم أو رقم وصل على أكثر من شحنة معه: يُسأل أيها أمامه، كما يسأله السيرفر
ApiFailure chooseAmong(List<WorkStop> found) =>
    ApiFailure(409, 'choose_parcel', 'هذا الرقم لأكثر من شحنة معك', const {}, [
      for (final WorkStop(:number, :stop) in found)
        ParcelChoice(
          code: number,
          number: number,
          recipientName: stop.recipientName,
          merchantName: stop.merchantName,
          branchName: null,
        ),
    ]);
