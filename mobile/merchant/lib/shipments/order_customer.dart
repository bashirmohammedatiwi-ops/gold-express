import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import 'call_customer.dart';
import 'order_copy.dart';
import 'order_row.dart';

/// لمن الطلب وأين يسكن، ومنها يتصل به أو يرسل له أين وصل
class OrderCustomer extends StatelessWidget {
  const OrderCustomer(this.order, {super.key});
  final OwnShipment order;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:recipientPhone, :recipientPhone2, :address, :notes, :customerText) = order;
    final muted = Texts.body.copyWith(color: context.palette.muted);
    final place = [
      placeText(order.governorate, order.areaName),
      if (address.trim().isNotEmpty) address,
    ].join('، ');
    return AppCard(
      children: [
        const Text('الزبون', style: Texts.title),
        Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (order.recipientName case final name?) Text(name, style: Texts.strong),
                  Text(formatPhone(recipientPhone), textDirection: TextDirection.ltr),
                  Text(place),
                ],
              ),
            ),
            OrderCopy('العنوان', place),
          ],
        ),
        if (order.postponedTo case final day?) Text('موعده ${formatDay(day)}', style: muted),
        if (notes != null && notes.trim().isNotEmpty) Text('ملاحظة للمندوب: $notes', style: muted),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 10,
          children: [
            Expanded(
              child: AppButton(
                'اتصل',
                icon: LucideIcons.phone,
                kind: ButtonKind.plain,
                onPressed: () => callCustomer(context, recipientPhone),
              ),
            ),
            if (customerText != null)
              Expanded(
                child: AppButton(
                  'أرسل له التتبع',
                  icon: LucideIcons.share2,
                  kind: ButtonKind.plain,
                  onPressed: () =>
                      SharePlus.instance.share(ShareParams(text: inOrderWords(customerText))),
                ),
              ),
          ],
        ),
        if (recipientPhone2 != null && recipientPhone2.isNotEmpty)
          AppButton(
            'اتصل بالرقم الثاني ${formatPhone(recipientPhone2)}',
            kind: ButtonKind.quiet,
            onPressed: () => callCustomer(context, recipientPhone2),
          ),
      ],
    );
  }
}
