import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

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

String placeText(Governorate governorate, String? area) => [governorate.label, ?area].join('، ');
String priceText(int codAmount) => codAmount == 0 ? 'مدفوعة' : formatNumber(codAmount);

/// ما يهمه بعد الحال: موعدها، أو من يحملها، أو متى تغيرت
String _whenOf({String? postponedTo, String? courier, required String changedAt}) => switch (null) {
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
      constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * 0.42),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        spacing: 3,
        children: [
          _Status(shipment),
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

/// لون الرواجع مخصص لها وحدها، ولا يضيع معناها عند القراءة دون ألوان.
class _Status extends StatelessWidget {
  const _Status(this.order);
  final OwnShipmentRow order;

  @override
  Widget build(BuildContext context) {
    if (order.tone != OwnTone.returning) return Pill(order.title, tone: order.tone.pill);
    return DecoratedBox(
      decoration: BoxDecoration(color: context.palette.backWash, borderRadius: Shape.pill),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
        child: Text(
          order.title,
          style: Texts.small.copyWith(color: context.palette.back, fontWeight: FontWeight.w700),
        ),
      ),
    );
  }
}

/// بطاقة القائمة. فتح الملف منفصل عن اتصال الزبون حتى لا يطلب رقمه بالخطأ.
class OrderCard extends StatelessWidget {
  const OrderCard(this.shipment, {super.key});
  final OwnShipmentRow shipment;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.small.copyWith(color: context.palette.muted);
    final identity = [
      'شحنة ${shipment.number}',
      if (shipment.reference case final ref? when ref.isNotEmpty && ref != shipment.number)
        'وصل $ref',
      if (shipment.oldNumber case final old?
          when old.isNotEmpty && old != shipment.reference && old != shipment.number)
        'القديم $old',
    ].join(' · ');
    return AppCard(
      padding: EdgeInsets.zero,
      spacing: 0,
      children: [
        MergeSemantics(
          child: Semantics(
            button: true,
            child: InkWell(
              onTap: () => context.push('/orders/${shipment.number}'),
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(16, 14, 16, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 6,
                  children: [
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      runSpacing: 4,
                      children: [
                        _Status(shipment),
                        Text(_when(shipment), style: muted),
                      ],
                    ),
                    _Recipient(shipment),
                    Text(identity, style: muted),
                    _Handling(shipment),
                    if (shipment.stage != null) StageLine(shipment.stage),
                  ],
                ),
              ),
            ),
          ),
        ),
        if (_canCall(shipment)) _Call(shipment.recipientPhone),
      ],
    );
  }
}

class _Recipient extends StatelessWidget {
  const _Recipient(this.order);
  final OwnShipmentRow order;

  @override
  Widget build(BuildContext context) {
    final muted = Texts.small.copyWith(color: context.palette.muted);
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 10,
      runSpacing: 6,
      children: [
        Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(order.recipientName ?? formatPhone(order.recipientPhone), style: Texts.strong),
            Text(
              [placeText(order.governorate, order.areaName), ?order.storeName].join(' · '),
              style: muted,
            ),
          ],
        ),
        if (order.codAmount == 0)
          const Pill('مدفوعة', tone: PillTone.good)
        else
          Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                priceText(order.codAmount),
                textDirection: TextDirection.ltr,
                style: Texts.figure.copyWith(fontSize: 20),
              ),
              Text(order.stage == null ? 'كان على الزبون' : 'التحصيل (د.ع)', style: muted),
            ],
          ),
      ],
    );
  }
}

class _Handling extends StatelessWidget {
  const _Handling(this.order);
  final OwnShipmentRow order;

  @override
  Widget build(BuildContext context) {
    final parcel = order.parcel;
    final parcelSize = order.parcelSize;
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 8,
      runSpacing: 5,
      children: [
        Text(
          [
            parcel == null ? 'طرد واحد' : 'الطرد ${parcel.no} من ${parcel.of}',
            if (parcelSize != null && parcelSize != ParcelSize.unknown) parcelSize.label,
          ].join(' · '),
          style: Texts.small.copyWith(color: context.palette.link, fontWeight: FontWeight.w700),
        ),
        if (order.fragile) const Pill('قابل للكسر', tone: PillTone.moving),
      ],
    );
  }
}

final _localMobile = RegExp(r'^07[0-9]{9}$');
bool _canCall(OwnShipmentRow order) =>
    order.stage != null &&
    (order.place == OwnPlace.yours ||
        order.place == OwnPlace.company ||
        order.place == OwnPlace.courier) &&
    _localMobile.hasMatch(order.recipientPhone);

class _Call extends StatelessWidget {
  const _Call(this.phone);
  final String phone;

  Future<void> _dial(BuildContext context) async {
    try {
      if (await launchUrl(Uri(scheme: 'tel', path: phone))) return;
    } on PlatformException {
      // بعض الأجهزة اللوحية لا تملك تطبيق هاتف.
    }
    if (context.mounted) showToast(context, 'تعذّر فتح الاتصال. رقم الزبون ${formatPhone(phone)}');
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border(top: BorderSide(color: palette.line)),
      ),
      child: TextButton(
        onPressed: () => _dial(context),
        style: TextButton.styleFrom(foregroundColor: palette.link, minimumSize: const Size(48, 48)),
        child: Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          children: [
            const Icon(LucideIcons.phone, size: 18),
            const Text('اتصل بالزبون', style: Texts.small),
            Text(
              formatPhone(phone),
              textDirection: TextDirection.ltr,
              style: Texts.body.copyWith(fontWeight: FontWeight.w700),
            ),
          ],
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
