import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

/// ما يحتاجه أحياناً عن الشحنة، في ورقة تصعد فوق زبونه
class ParcelSheet extends StatelessWidget {
  const ParcelSheet(this.stop, {super.key, required this.maxVisits});
  final CourierStop stop;
  final int maxVisits;

  static Future<void> open(BuildContext context, CourierStop stop, {required int maxVisits}) =>
      showSheet<void>(
        context,
        title: 'تفاصيلها',
        child: ParcelSheet(stop, maxVisits: maxVisits),
      );

  @override
  Widget build(BuildContext context) {
    final facts = [
      ('المتجر', stop.storeName ?? stop.merchantName),
      ('فيها', stop.description ?? 'لم يكتبه التاجر'),
      if (stop.pieces > 1) ('القطع', '${stop.pieces}'),
      ('الفتح قبل الدفع', stop.allowOpen ? 'مسموح' : 'غير مسموح'),
      ('الزيارة', '${stop.visit} من $maxVisits'),
      ('هاتف الزبون', formatPhone(stop.phone)),
      if (stop.phone2 case final phone2?) ('رقم ثانٍ', formatPhone(phone2)),
      ('رقم الشحنة', stop.number),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (index, (label, value)) in facts.indexed) ...[
          if (index > 0) Divider(height: 1, color: context.palette.line),
          _Fact(label, value),
        ],
        const SizedBox(height: 14),
        if (stop.phone2 case final phone2?)
          AppButton(
            'اتصل بالرقم الثاني',
            kind: ButtonKind.plain,
            icon: LucideIcons.phone,
            onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone2)),
          ),
        AppButton('إغلاق', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
      ],
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Padding(
      padding: const EdgeInsets.symmetric(vertical: 11),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        spacing: 16,
        children: [
          Text(label, style: Texts.body.copyWith(color: context.palette.muted)),
          Expanded(
            child: Text(value, textAlign: TextAlign.end, style: Texts.strong),
          ),
        ],
      ),
    ),
  );
}
