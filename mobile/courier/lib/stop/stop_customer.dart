import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/stop_rows.dart';
import '../day/work_day.dart';
import 'customer_links.dart';

/// من هو الزبون وأين، وكيف يصله
class StopCustomer extends StatelessWidget {
  const StopCustomer(this.stop, {super.key, required this.maxVisits});
  final WorkStop stop;
  final int maxVisits;

  void _call() => launchUrl(Uri(scheme: 'tel', path: stop.stop.phone));

  void _map() => launchUrl(mapTo(stop.stop), mode: LaunchMode.externalApplication);

  @override
  Widget build(BuildContext context) {
    final CourierStop(:address, :notes, :allowOpen) = stop.stop;
    return AppCard(
      spacing: 14,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(stop.name, style: Texts.title),
            Text(address, style: Texts.strong.copyWith(fontWeight: FontWeight.w500)),
            StopPills(stop.stop, maxVisits: maxVisits),
          ],
        ),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton('اتصال', icon: LucideIcons.phone, onPressed: _call),
            ),
            Expanded(
              child: AppButton(
                'خريطة',
                kind: ButtonKind.plain,
                icon: LucideIcons.mapPin,
                onPressed: _map,
              ),
            ),
          ],
        ),
        if (stop.stop.customerPlace != null)
          const _Remark(LucideIcons.locateFixed, 'أرسل موقعه، والخريطة تفتح عليه'),
        if (notes != null) _Remark(LucideIcons.stickyNote, notes),
        _Remark(
          allowOpen ? LucideIcons.packageOpen : LucideIcons.package,
          allowOpen ? 'يُسمح بفتحها قبل الدفع' : 'لا تُفتح قبل الدفع',
        ),
      ],
    );
  }
}

class _Remark extends StatelessWidget {
  const _Remark(this.icon, this.text);
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    spacing: 10,
    children: [
      Icon(icon, size: 22),
      Expanded(child: Text(text)),
    ],
  );
}

/// ما يحتاجه أحياناً، ومطوي حتى يطلبه
class StopParcel extends StatelessWidget {
  const StopParcel(this.stop, {super.key, required this.maxVisits});
  final CourierStop stop;
  final int maxVisits;

  void _whatsApp() => launchUrl(whatsAppTo(stop), mode: LaunchMode.externalApplication);

  @override
  Widget build(BuildContext context) => Disclosure(
    'رقم الشحنة والمتجر',
    children: [
      AppCard.rows([
        LineRow(label: 'رقم الشحنة', title: stop.number),
        LineRow(label: 'المتجر', title: stop.storeName ?? stop.merchantName),
        LineRow(
          label: 'فيها',
          title: stop.description ?? 'لم يكتبه التاجر',
          note: stop.pieces > 1 ? 'القطع: ${stop.pieces}' : null,
        ),
        LineRow(label: 'الزيارة', title: '${stop.visit} من $maxVisits'),
        LineRow(label: 'هاتف الزبون', title: formatPhone(stop.phone)),
        if (stop.phone2 case final phone2?)
          LineRow(
            label: 'رقم ثانٍ',
            title: formatPhone(phone2),
            aside: const Icon(LucideIcons.phone, size: 20),
            onTap: () => launchUrl(Uri(scheme: 'tel', path: phone2)),
          ),
        LineRow(
          title: 'واتساب',
          note: 'ومعه رابط صفحته',
          mark: const Icon(LucideIcons.messageCircle),
          onTap: _whatsApp,
        ),
      ]),
    ],
  );
}
