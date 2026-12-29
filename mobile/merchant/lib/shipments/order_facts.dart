import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

/// بيانات الشحنة: اسم كل معلومة وقيمتها على سطر، وما لا قيمة له لا سطر له
class OrderFacts extends StatelessWidget {
  const OrderFacts(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:recipientPhone, :recipientPhone2, :postponedTo, :declaredValue, :parcel) =
        shipment;
    return AppCard.rows([
      _Fact('الهاتف', formatPhone(recipientPhone), call: recipientPhone),
      if (recipientPhone2 != null)
        _Fact('رقم بديل', formatPhone(recipientPhone2), call: recipientPhone2),
      for (final (label, value) in [
        ('العنوان', shipment.address),
        ('الموعد', postponedTo == null ? null : formatDay(postponedTo)),
        ('الطرد', parcel == null ? null : '${parcel.no} من ${parcel.of} من طلب واحد'),
        ('المحتوى', shipment.description),
        if (shipment.fragile) ('المناولة', 'قابل للكسر'),
        ('حجم الطرد', shipment.parcelSize?.label),
        ('قناة البيع', shipment.channelName),
        ('قيمة البضاعة', declaredValue == null ? null : formatNumber(declaredValue)),
        ('المتجر', shipment.storeName),
        ('ملاحظة للمندوب', shipment.notes),
        ('رقم الوصل عندك', shipment.reference),
        ('رقمها القديم', shipment.oldNumber),
      ])
        if (value != null) _Fact(label, value),
    ]);
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value, {this.call});
  final String label;
  final String value;

  /// رقم يُتصل به بضغطة على سطره
  final String? call;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final line = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 48),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 11),
        child: Row(
          spacing: 14,
          children: [
            Text(label, style: Texts.body.copyWith(color: palette.muted)),
            Expanded(
              child: Text(value, textAlign: TextAlign.end, style: Texts.strong),
            ),
            if (call != null) Icon(LucideIcons.phone, size: 20, color: palette.link),
          ],
        ),
      ),
    );
    return switch (call) {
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
