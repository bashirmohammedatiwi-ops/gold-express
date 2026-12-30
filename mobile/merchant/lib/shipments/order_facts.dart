import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'order_copy.dart';

/// معلومات الاتصال منفصلة عن تعليمات الطرد ومراجع المتجر.
class OrderFacts extends StatelessWidget {
  const OrderFacts(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:recipientPhone, :recipientPhone2, :postponedTo, :declaredValue, :parcel) =
        shipment;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows([
          const _Heading(LucideIcons.mapPin, 'بيانات التوصيل'),
          _Fact('الهاتف', formatPhone(recipientPhone), call: recipientPhone),
          if (recipientPhone2 != null && recipientPhone2.isNotEmpty)
            _Fact('رقم بديل', formatPhone(recipientPhone2), call: recipientPhone2),
          if (shipment.address.trim().isNotEmpty) _Fact('العنوان', shipment.address, canCopy: true),
          if (postponedTo != null) _Fact('الموعد', formatDay(postponedTo)),
          if (shipment.notes case final notes? when notes.trim().isNotEmpty)
            _Fact('ملاحظة للمندوب', notes),
        ]),
        AppCard.rows([
          const _Heading(LucideIcons.package, 'تفاصيل الطرد'),
          if (parcel != null) _Fact('الطرد', '${parcel.no} من ${parcel.of} من طلب واحد'),
          if (shipment.fragile) const _Fact('المناولة', 'قابل للكسر'),
          if (shipment.parcelSize case final size? when size.label.isNotEmpty)
            _Fact('حجم الطرد', size.label),
          _Fact('عدد القطع', formatNumber(shipment.pieces)),
          if (shipment.description case final description? when description.trim().isNotEmpty)
            _Fact('المحتوى', description),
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
            ('رقمها القديم', shipment.oldNumber),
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
  const _Fact(this.label, this.value, {this.call, this.canCopy = false});
  final String label;
  final String value;
  final String? call;
  final bool canCopy;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final line = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 50),
      child: Row(
        spacing: 8,
        children: [
          Expanded(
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
                    style: Texts.small.copyWith(color: palette.muted, fontWeight: FontWeight.w700),
                  ),
                  Text(
                    value,
                    style: Texts.strong,
                    textDirection: call == null ? null : TextDirection.ltr,
                  ),
                ],
              ),
            ),
          ),
          if (call != null) Icon(LucideIcons.phone, size: 20, color: palette.link),
          if (canCopy) OrderCopy(label, value),
        ],
      ),
    );
    return switch (call) {
      null when canCopy => line,
      null => MergeSemantics(child: line),
      final phone => Semantics(
        button: true,
        label: '$label $value، اتصل به',
        excludeSemantics: true,
        child: InkWell(
          onTap: () => launchUrl(Uri(scheme: 'tel', path: phone)),
          child: line,
        ),
      ),
    };
  }
}
