import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

extension ToneOf on OwnTone {
  PillTone get pill => switch (this) {
    OwnTone.moving => PillTone.moving,
    OwnTone.waiting => PillTone.waiting,
    OwnTone.good => PillTone.good,
    OwnTone.bad => PillTone.bad,
    OwnTone.plain || OwnTone.returning || OwnTone.unknown => PillTone.plain,
  };
}

String placeText(Governorate governorate, String? area) => [governorate.label, ?area].join('، ');

/// شحنة في قائمة: لمن، وأين، وحالها، ومتى تغير
class OrderRow extends StatelessWidget {
  const OrderRow(this.shipment, {super.key, this.onTap});
  final OwnShipmentRow shipment;

  /// غائب يفتح ملفها
  final VoidCallback? onTap;

  String get _when => switch (shipment) {
    OwnShipmentRow(:final postponedTo?) => 'موعدها ${formatDay(postponedTo)}',
    OwnShipmentRow(:final courierName?) => 'مع ${firstName(courierName)}',
    _ => formatMoment(shipment.statusChangedAt),
  };

  @override
  Widget build(BuildContext context) => LineRow(
    title: shipment.recipientName ?? formatPhone(shipment.recipientPhone),
    note: placeText(shipment.governorate, shipment.areaName),
    onTap: onTap ?? () => context.push('/orders/${shipment.number}'),
    // نصيبه من السطر محدود، فلا يضيق اسم الزبون مع خط كبير
    aside: ConstrainedBox(
      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.42),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        spacing: 3,
        children: [
          Pill(shipment.title, tone: shipment.tone.pill),
          Text(
            _when,
            textAlign: TextAlign.end,
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
        ],
      ),
    ),
  );
}
