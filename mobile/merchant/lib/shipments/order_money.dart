import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../changes/asking_change.dart';
import '../printing/print_screen.dart';
import 'order_row.dart';
import 'pay_lines.dart';
import 'where.dart';

/// ما يدفعه الزبون وما يبقى لصاحبه. وما لم يصل لا يُوعد صاحبه بمال منه
class OrderMoney extends StatelessWidget {
  const OrderMoney(this.order, {super.key});
  final OwnShipment order;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:codAmount, :fee, :net, :amount, :place) = order;
    final palette = context.palette;
    final isGone = place == OwnPlace.back || place == OwnPlace.ended;
    return AppCard(
      children: [
        const Text('المبلغ', style: Texts.title),
        if (isGone) ...[
          Text(
            codAmount == 0
                ? 'لم يكن على الزبون مبلغ.'
                : 'كان على الزبون ${formatNumber(codAmount)}، ولم يُؤخذ منه.',
          ),
          if (chargeOfReturn(order) case final charge?) Text(charge, style: Texts.strong),
        ] else ...[
          PayLines(pays: codAmount, fee: fee, net: net),
          if (codAmount > 0 && (net ?? 1) > 0)
            if (order.due case final due?)
              _WhereMoney(due)
            else if (net != null)
              Text(whenYours(place), style: Texts.body.copyWith(color: palette.muted)),
          if (fee != null && codAmount > 0 && codAmount < fee)
            const Notice('المبلغ أقل من أجرة التوصيل، فيُسجل الفرق عليك.', tone: Tone.warn),
        ],
        // البطاقة فوقه أو سطر التغيير يقولان الطلب نفسه
        if (amount.text case final text?
            when amount.ask == null && order.changeOf(ChangeKind.amount) == null)
          Text(
            inOrderWords(text),
            style: Texts.body.copyWith(
              color: amount.tone.textColor(palette),
              fontWeight: FontWeight.w600,
            ),
          ),
      ],
    );
  }
}

/// وصل الطلب، فأين ماله؟ بأسماء شاشة «المال» نفسها، ويفتح الكشف الذي هو فيه
class _WhereMoney extends StatelessWidget {
  const _WhereMoney(this.due);
  final OwnShipmentDue due;

  @override
  Widget build(BuildContext context) {
    final OwnShipmentDue(:place, :payoutId) = due;
    final (title, note, icon, tone) = switch (place) {
      DuePlace.waiting => (
        'ماله عند المندوب',
        'يصير جاهزاً لك عندما يصل الفرع',
        LucideIcons.bike,
        Tone.warn,
      ),
      DuePlace.available => ('ماله جاهز لك', 'تطلبه من «المال»', LucideIcons.wallet, Tone.good),
      DuePlace.reserved => (
        'ماله في كشف $payoutId',
        'لم تستلمه بعد',
        LucideIcons.fileText,
        Tone.neutral,
      ),
      DuePlace.paid => ('استلمت ماله', 'في كشف $payoutId', LucideIcons.check, Tone.good),
      DuePlace.held => ('نتحقق من ماله', 'فيه مشكلة مفتوحة', LucideIcons.search, Tone.bad),
      DuePlace.unknown => ('صار في حسابك', null, LucideIcons.wallet, Tone.neutral),
    };
    return LineRow(
      title: title,
      note: note,
      mark: DiamondIcon(icon, tone: tone),
      onTap: payoutId == null ? null : () => context.push('/money/statements/$payoutId'),
    );
  }
}

/// أرقام الطلب كله بترتيب طروده، وما بقي منها عنده وحده. فالعدد مكتوب على كل ملصق منها
List<String> labelsOf(OwnShipment order) => [
  for (final one in [
    (no: order.parcel?.no ?? 1, number: order.number),
    for (final sibling in order.siblings)
      if (sibling.status == OwnShipmentSiblingStatus.newValue)
        (no: sibling.no, number: sibling.number),
  ]..sort((a, b) => a.no.compareTo(b.no)))
    one.number,
];

/// بقية طرود الطلب: أين كل منها، وكم على الزبون عنها كلها
class OrderTogether extends StatelessWidget {
  const OrderTogether(this.order, {super.key});
  final OwnShipment order;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:parcel, :siblings, :codAmount, :fee) = order;
    final muted = Texts.body.copyWith(color: context.palette.muted);
    // ما أُلغي لا مبلغ له
    final alive = [
      for (final one in siblings)
        if (one.status != OwnShipmentSiblingStatus.cancelled) one,
    ];
    final paid = alive.fold(codAmount, (sum, one) => sum + one.codAmount);
    final fees = fee == null ? null : alive.fold(fee, (sum, one) => sum + (one.fee ?? 0));
    final labels = labelsOf(order);
    return AppCard(
      children: [
        Text('الطرد ${parcel?.no} من ${parcel?.of} في هذا الطلب', style: Texts.title),
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final one in siblings)
              LineRow(
                title: 'الطرد ${one.no}',
                note: '${inOrderWords(arrivedWord(one.title))}، ${priceText(one.codAmount)}',
                mark: const DiamondIcon(LucideIcons.package),
                onTap: () => context.push('/orders/${one.number}'),
              ),
          ],
        ),
        Text(
          [
            'عنها كلها ${formatNumber(paid)} من الزبون',
            if (fees != null) 'أجرة التوصيل ${formatNumber(fees)}',
          ].join('، و'),
          style: muted,
        ),
        if (order.mayPrint && labels.length > 1)
          AppButton(
            'اطبع ملصقاتها كلها',
            icon: LucideIcons.printer,
            kind: ButtonKind.plain,
            onPressed: () => openPrint(context, labels),
          ),
      ],
    );
  }
}
