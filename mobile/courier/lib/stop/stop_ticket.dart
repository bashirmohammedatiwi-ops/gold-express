import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import '../day/stop_rows.dart';
import '../day/work_day.dart';
import '../reach.dart';
import 'customer_links.dart';
import 'parcel_sheet.dart';

/// وصل الزبون: من هو وأين وكيف يصله، وعلى الكعب كم يأخذ منه
class StopTicket extends StatelessWidget {
  const StopTicket(
    this.stop, {
    super.key,
    required this.maxVisits,
    required this.highValueFrom,
    this.rest = const [],
    this.order,
    this.proof = const [],
  });
  final WorkStop stop;
  final int maxVisits;
  final int? highValueFrom;

  /// بقية طلبه مما معه
  final List<WorkStop> rest;

  /// الوقفة رقم كم من يومه، للذي أمامه الآن وحده
  final int? order;

  /// تحت المبلغ: صورة التسليم أو رمزه
  final List<Widget> proof;

  @override
  Widget build(BuildContext context) {
    final CourierStop(:address, :notes, :customerPlace, :parcel) = stop.stop;
    final amount = stop.amount;
    final muted = Texts.small.copyWith(color: context.palette.muted);
    return Ticket(
      stub: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StubAmount(
            amount == 0 ? 'مدفوعة مسبقاً' : 'خذ من الزبون',
            amount == 0 ? 'بلا نقد' : formatNumber(amount),
          ),
          if (!stop.isChanged) ?_answered(context),
          for (final part in proof) Padding(padding: const EdgeInsets.only(top: 12), child: part),
        ],
      ),
      children: [
        Row(
          children: [
            Expanded(
              child: Text(order == null ? stop.area : '${stop.area}، الوقفة $order', style: muted),
            ),
            _DetailsButton(() => ParcelSheet.open(context, stop.stop, maxVisits: maxVisits)),
          ],
        ),
        Text(stop.name, style: Texts.title.copyWith(fontSize: 27)),
        Text(address, style: Texts.body.copyWith(fontSize: 17)),
        StopPills(stop.stop, maxVisits: maxVisits, highValueFrom: highValueFrom),
        // لا يخرج من عند الباب وبقية الطلب في سيارته
        if (parcel != null)
          _Remark(LucideIcons.package, 'طرد ${parcel.no} من ${parcel.of} من طلب واحد'),
        if (rest.isNotEmpty) _Remark(LucideIcons.packagePlus, _restText),
        if (customerPlace != null)
          const _Remark(LucideIcons.locateFixed, 'أرسل موقعه، والخريطة تفتح عليه'),
        if (notes != null) _Remark(LucideIcons.stickyNote, notes),
        if (stop.stop.handling case final handling?) _Remark(LucideIcons.package, handling),
        if (!stop.stop.allowOpen) const _Remark(LucideIcons.package, 'لا تُفتح قبل الدفع'),
        // عاد إليه باتفاق وهو أمامه: المبلغ الجديد أهم من طرق الوصول
        if (stop.back == null) ...[
          const SizedBox(height: 10),
          Reach(phone: stop.stop.phone, map: mapTo(stop.stop), whatsApp: whatsAppTo(stop.stop)),
        ],
      ],
    );
  }

  /// لا يعطيه واحدة وينسى أختها، ويقبض كل واحدة وحدها
  String get _restText {
    final amount = rest.fold(0, (sum, one) => sum + one.amount);
    final money = amount == 0 ? 'بلا نقد' : 'مبلغها ${formatNumber(amount)}';
    return 'معك من طلبه ${countParcels(rest.length)} غيرها، $money. تظهر بعدها';
  }

  /// رد التاجر على المبلغ الذي طلبه الزبون. ما يرجع منها له بطاقته
  Widget? _answered(BuildContext context) {
    if (stop.back != null) return null;
    final amount = formatNumber(stop.amount);
    final (text, color) = switch (stop.stop.askedAmount?.status) {
      _ when stop.heard != null => ('وافق التاجر على $amount', context.palette.good),
      AmountStatus.approved => ('وافق التاجر على $amount', context.palette.good),
      AmountStatus.refused => ('رفض التاجر: يبقى $amount', context.palette.bad),
      AmountStatus.expired => ('لم يرد التاجر: يبقى $amount', context.palette.muted),
      _ => (null, null),
    };
    if (text == null) return null;
    return Text(text, style: Texts.strong.copyWith(color: color));
  }
}

class _DetailsButton extends StatelessWidget {
  const _DetailsButton(this.onPressed);
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => TextButton(
    onPressed: onPressed,
    style: TextButton.styleFrom(
      foregroundColor: context.palette.link,
      minimumSize: const Size(48, 48),
      padding: const EdgeInsets.symmetric(horizontal: 10),
      textStyle: Texts.body.copyWith(fontWeight: FontWeight.w600),
      shape: RoundedRectangleBorder(borderRadius: Shape.control),
    ),
    child: const Text('تفاصيلها'),
  );
}

class _Remark extends StatelessWidget {
  const _Remark(this.icon, this.text);
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 8),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 10,
      children: [
        Icon(icon, size: 21, color: context.palette.goldText),
        Expanded(child: Text(text)),
      ],
    ),
  );
}

/// الذي بعده، مطوي تحت الوصل، ليعرف إلى أين يتجه
class NextUnder extends StatelessWidget {
  const NextUnder(this.next, {super.key, required this.onOpen});
  final WorkStop next;
  final VoidCallback onOpen;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: 14),
    child: Material(
      color: Ground.veil,
      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(18)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
          child: Row(
            spacing: 10,
            children: [
              Expanded(
                child: Text(
                  'ثم ${next.name}، ${next.stop.address}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Texts.body.copyWith(color: Palette.onHero),
                ),
              ),
              Text(moneyText(next.amount), style: Texts.strong.copyWith(color: Palette.onHero)),
            ],
          ),
        ),
      ),
    ),
  );
}
