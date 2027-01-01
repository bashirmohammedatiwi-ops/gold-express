import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'call_customer.dart';
import 'pay_lines.dart';
import 'where.dart';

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
String priceText(int codAmount) => codAmount == 0 ? 'مدفوع' : formatNumber(codAmount);

/// طلب بين غيره: لمن، وأين، وأين وصل الآن بجملة واحدة، والمبلغ
class OrderRow extends ConsumerWidget {
  const OrderRow(this.order, {super.key, this.onTap, this.isRich = false});
  final OwnShipmentRow order;

  /// غائب يفتح صفحته
  final VoidCallback? onTap;

  /// في القوائم الطويلة: رقمه ومتجره وطرده، فيُعرف من غيره بلا فتح
  final bool isRich;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = context.palette;
    final muted = Texts.small.copyWith(color: palette.muted);
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: InkWell(
          onTap: onTap ?? () => context.push('/orders/${order.number}'),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 13),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 12,
              children: [
                order.need == null
                    ? order.place.mark
                    : const DiamondIcon(LucideIcons.triangleAlert, tone: Tone.warn),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 2,
                    children: [
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 10,
                        children: [
                          Text(
                            order.recipientName ?? formatPhone(order.recipientPhone),
                            style: Texts.strong,
                          ),
                          // من يجهّز ويسلّم لا يعنيه المبلغ
                          if (ref.watch(nowProvider).seesAmounts && !_isBackWithNothing)
                            Text(
                              priceText(order.codAmount),
                              style: Texts.strong.copyWith(
                                color: order.codAmount == 0 ? palette.good : null,
                              ),
                            ),
                        ],
                      ),
                      Text(
                        [
                          placeText(order.governorate, order.areaName),
                          if (isRich) ?order.storeName,
                        ].join(' · '),
                        style: muted,
                      ),
                      Text(
                        whereIs(order),
                        style: Texts.small.copyWith(
                          fontWeight: FontWeight.w700,
                          color: _colorOf(palette),
                        ),
                      ),
                      if (isRich) ...[Text(_identity, style: muted), _Handling(order)],
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// ما ينتظره بلون الانتباه، والراجع بلونه وحده فلا يختلط بما وصل
  Color _colorOf(Palette palette) => order.need != null || order.next != null
      ? palette.goldText
      : switch (order.place) {
          OwnPlace.arrived => palette.good,
          OwnPlace.back => palette.back,
          _ => palette.ink,
        };

  /// باقي التسليم الجزئي يرجع وحده بلا مبلغ. «مدفوع» بالأخضر تقول إن ماله وصل
  bool get _isBackWithNothing =>
      order.codAmount == 0 && (order.place == OwnPlace.back || order.place == OwnPlace.ended);

  String get _identity => [
    order.number,
    if (order.reference case final ref? when ref.isNotEmpty && ref != order.number) 'وصل $ref',
    if (order.oldNumber case final old?
        when old.isNotEmpty && old != order.reference && old != order.number)
      'القديم $old',
    formatMoment(order.statusChangedAt),
  ].join(' · ');
}

/// بطاقة القائمة. فتح الطلب منفصل عن الاتصال حتى لا يُطلب رقم الزبون بالخطأ
class OrderCard extends StatelessWidget {
  const OrderCard(this.order, {super.key});
  final OwnShipmentRow order;

  @override
  Widget build(BuildContext context) => AppCard(
    padding: const EdgeInsets.fromLTRB(6, 0, 14, 0),
    children: [
      Row(
        spacing: 4,
        children: [
          Expanded(child: OrderRow(order, isRich: true)),
          if (_canCall(order))
            IconButton(
              tooltip: 'اتصل بالزبون ${formatPhone(order.recipientPhone)}',
              constraints: const BoxConstraints.tightFor(width: 48, height: 48),
              icon: Icon(LucideIcons.phone, size: 21, color: context.palette.link),
              onPressed: () => callCustomer(context, order.recipientPhone),
            )
          else
            const SizedBox(width: 8),
        ],
      ),
    ],
  );
}

/// ما يغيّر كيف يُحمل: طرد من عدة، أو كبير، أو ينكسر
class _Handling extends StatelessWidget {
  const _Handling(this.order);
  final OwnShipmentRow order;

  @override
  Widget build(BuildContext context) {
    final OwnShipmentRow(:parcel, :parcelSize, :fragile) = order;
    final facts = [
      if (parcel != null) 'الطرد ${parcel.no} من ${parcel.of}',
      if (parcelSize != null && parcelSize != ParcelSize.unknown) parcelSize.label,
      if (fragile) 'قابل للكسر',
    ];
    if (facts.isEmpty) return const SizedBox.shrink();
    return Text(
      facts.join(' · '),
      style: Texts.small.copyWith(color: context.palette.link, fontWeight: FontWeight.w700),
    );
  }
}

final _localMobile = RegExp(r'^07[0-9]{9}$');
bool _canCall(OwnShipmentRow order) =>
    order.stage != null &&
    road.contains(order.place) &&
    order.place != OwnPlace.arrived &&
    _localMobile.hasMatch(order.recipientPhone);
