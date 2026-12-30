import 'package:dahab_kit/dahab_kit.dart';

import '../help/help_data.dart';
import '../session/me.dart';

/// لا نأخذ مساراً من نص الإشعار. المعرّف وحده يدخل مساراً معروفاً ومتاحاً لعمله.
({String path, OwnView? view})? destinationFor(MemberNow now, AppNoticeOpens opens) {
  final AppNoticeOpens(:what, :id) = opens;
  final validId = RegExp(r'^[1-9][0-9]*$').hasMatch(id) && int.tryParse(id) != null;
  final shipment = RegExp(r'^[0-9]+(-R[1-9][0-9]?)?$').hasMatch(id);
  final orders = now.can(MemberPower.shipmentsRead);
  final hands = now.can(MemberPower.shipmentsHandover);
  final path = switch (what) {
    AppNoticeOpensWhat.shipment when orders && shipment => '/orders/$id',
    AppNoticeOpensWhat.needs || AppNoticeOpensWhat.arrivedToday when orders => '/orders',
    AppNoticeOpensWhat.handover when hands && validId => '/handovers/$id',
    AppNoticeOpensWhat.pickups when hands => '/batch',
    AppNoticeOpensWhat.ticket when now.usesHelp && validId => '/help/tickets/$id',
    AppNoticeOpensWhat.payout when now.can(MemberPower.moneyUse) && validId =>
      '/money/statements/$id',
    AppNoticeOpensWhat.compensation when now.seesCompensations && validId =>
      '/help/compensations/$id',
    _ => null,
  };
  if (path == null) return null;
  final view = switch (what) {
    AppNoticeOpensWhat.needs => OwnView.needs,
    AppNoticeOpensWhat.arrivedToday => OwnView.delivered,
    _ => null,
  };
  return (path: path, view: view);
}
