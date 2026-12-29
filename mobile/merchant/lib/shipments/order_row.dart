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

  /// لون الحال إذا كُتبت كلاماً
  Color textColor(Palette palette) => switch (this) {
    OwnTone.moving || OwnTone.waiting => palette.goldText,
    OwnTone.good => palette.good,
    OwnTone.returning => palette.back,
    OwnTone.bad => palette.bad,
    OwnTone.plain || OwnTone.unknown => palette.ink,
  };
}

String placeText(Governorate governorate, String? area) =>
    [governorate.label, ?area].join('، ');
String priceText(int codAmount) =>
    codAmount == 0 ? 'مدفوعة' : formatNumber(codAmount);

/// ما يهمه بعد الحال: موعدها، أو من يحملها، أو متى تغيرت
String _whenOf({
  String? postponedTo,
  String? courier,
  required String changedAt,
}) => switch (null) {
  _ when postponedTo != null => 'موعدها ${formatDay(postponedTo)}',
  _ when courier != null => 'مع ${firstName(courier)}',
  _ => formatMoment(changedAt),
};

/// «خرجت للتوصيل، مع حسين»
String stateText(OwnShipment shipment) =>
    '${shipment.title}، ${_whenOf(postponedTo: shipment.postponedTo, courier: shipment.courierName, changedAt: shipment.statusChangedAt)}';

/// أين هي من يد التاجر إلى يد زبونه. لا شيء لما لم يعد يمشي إليه
class StageLine extends StatelessWidget {
  const StageLine(this.stage, {super.key, this.showsNames = false});
  final OwnStage? stage;
  final bool showsNames;

  static final _all = [
    for (final stage in OwnStage.values)
      if (stage != OwnStage.unknown) stage,
  ];

  @override
  Widget build(BuildContext context) => switch (stage) {
    null || OwnStage.unknown => const SizedBox.shrink(),
    final stage => JourneyLine(
      names: [for (final one in _all) one.label],
      at: _all.indexOf(stage),
      showsNames: showsNames,
    ),
  };
}

/// شحنة في قائمة قصيرة بين غيرها: لمن، وأين، وحالها
class OrderRow extends StatelessWidget {
  const OrderRow(this.shipment, {super.key, this.onTap});
  final OwnShipmentRow shipment;

  /// غائب يفتح ملفها
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => LineRow(
    title: shipment.recipientName ?? formatPhone(shipment.recipientPhone),
    note: placeText(shipment.governorate, shipment.areaName),
    onTap: onTap ?? () => context.push('/orders/${shipment.number}'),
    // نصيبه من السطر محدود، فلا يضيق اسم الزبون مع خط كبير
    aside: ConstrainedBox(
      constraints: BoxConstraints(
        maxWidth: MediaQuery.sizeOf(context).width * 0.42,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        spacing: 3,
        children: [
          Pill(shipment.title, tone: shipment.tone.pill),
          Text(
            _when(shipment),
            textAlign: TextAlign.end,
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
        ],
      ),
    ),
  );
}

/// شحنة في «شحناتي»: لمن وبكم، وأين هي من طريقها
class OrderCard extends StatelessWidget {
  const OrderCard(this.shipment, {super.key});
  final OwnShipmentRow shipment;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: InkWell(
          borderRadius: Shape.card,
          onTap: () => context.push('/orders/${shipment.number}'),
          child: AppCard(
            spacing: 6,
            children: [
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 12,
                children: [
                  Text(
                    shipment.recipientName ??
                        formatPhone(shipment.recipientPhone),
                    style: Texts.strong,
                  ),
                  Text(
                    priceText(shipment.codAmount),
                    style: Texts.figure.copyWith(fontSize: 21),
                  ),
                ],
              ),
              Text(
                placeText(shipment.governorate, shipment.areaName),
                style: Texts.small.copyWith(color: palette.muted),
              ),
              Text(
                [
                  'شحنة ${shipment.number}',
                  if (shipment.reference case final reference?)
                    'وصل $reference',
                  ?shipment.storeName,
                ].join(' · '),
                style: Texts.small.copyWith(color: palette.muted),
              ),
              StageLine(shipment.stage),
              Text(
                '${shipment.title}، ${_when(shipment)}',
                style: Texts.body.copyWith(
                  color: shipment.tone.textColor(palette),
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

String _when(OwnShipmentRow shipment) => _whenOf(
  postponedTo: shipment.postponedTo,
  courier: shipment.courierName,
  changedAt: shipment.statusChangedAt,
);
