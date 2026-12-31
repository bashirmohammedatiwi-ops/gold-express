import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// ما كُتب عن الطرد والطلب. الزبون والمبلغ في بطاقتيهما فوقها
class OrderFacts extends StatelessWidget {
  const OrderFacts(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:declaredValue, :parcel) = shipment;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows([
          const _Heading(LucideIcons.package, 'تفاصيل الطرد'),
          if (parcel != null) _Fact('الطرد', '${parcel.no} من ${parcel.of} من طلب واحد'),
          if (shipment.fragile) const _Fact('المناولة', 'قابل للكسر'),
          if (shipment.parcelSize case final size? when size.label.isNotEmpty)
            _Fact('حجم الطرد', size.label),
          _Fact('عدد القطع', formatNumber(shipment.pieces)),
          if (shipment.description case final description? when description.trim().isNotEmpty)
            _Fact('البضاعة', description),
          for (final good in shipment.goods) _Fact(good.name, '× ${formatNumber(good.count)}'),
          _Fact('فتح الطرد قبل الدفع', shipment.allowOpen ? 'مسموح' : 'غير مسموح'),
          if (declaredValue != null) _Fact('قيمة البضاعة', formatNumber(declaredValue)),
        ]),
        AppCard.rows([
          const _Heading(LucideIcons.store, 'بيانات الطلب'),
          _Fact('تاريخ الإضافة', formatMoment(shipment.createdAt)),
          for (final (label, value) in [
            ('المتجر', shipment.storeName),
            ('قناة البيع', shipment.channelName),
            ('رقم الوصل عندك', shipment.reference),
            ('رقمه القديم', shipment.oldNumber),
          ])
            if (value != null && value.trim().isNotEmpty) _Fact(label, value),
        ]),
      ],
    );
  }
}

class _Heading extends StatelessWidget {
  const _Heading(this.icon, this.title);
  final IconData icon;
  final String title;

  @override
  Widget build(BuildContext context) => Semantics(
    header: true,
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Row(
        spacing: 10,
        children: [
          Icon(icon, size: 21, color: context.palette.link),
          Expanded(
            child: Text(title, style: Texts.strong.copyWith(color: context.palette.link)),
          ),
        ],
      ),
    ),
  );
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 50),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: SizedBox(
          width: double.infinity,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 12,
              runSpacing: 3,
              children: [
                Text(
                  label,
                  style: Texts.small.copyWith(
                    color: context.palette.muted,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(value, style: Texts.strong),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
