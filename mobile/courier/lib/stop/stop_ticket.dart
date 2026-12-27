import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/stop_rows.dart';
import '../day/work_day.dart';
import 'customer_links.dart';
import 'parcel_sheet.dart';

/// وصل الزبون: من هو وأين وكيف يصله، وعلى الكعب كم يأخذ منه
class StopTicket extends StatelessWidget {
  const StopTicket(this.stop, {super.key, required this.maxVisits, this.order});
  final WorkStop stop;
  final int maxVisits;

  /// الوقفة رقم كم من يومه، للذي أمامه الآن وحده
  final int? order;

  @override
  Widget build(BuildContext context) {
    final CourierStop(:address, :notes, :customerPlace) = stop.stop;
    final amount = stop.amount;
    final muted = Texts.small.copyWith(color: context.palette.muted);
    return Ticket(
      stub: StubAmount(
        amount == 0 ? 'مدفوعة مسبقاً' : 'خذ من الزبون',
        amount == 0 ? 'بلا نقد' : formatNumber(amount),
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
        StopPills(stop.stop, maxVisits: maxVisits),
        if (customerPlace != null)
          const _Remark(LucideIcons.locateFixed, 'أرسل موقعه، والخريطة تفتح عليه'),
        if (notes != null) _Remark(LucideIcons.stickyNote, notes),
        if (!stop.stop.allowOpen) const _Remark(LucideIcons.package, 'لا تُفتح قبل الدفع'),
        const SizedBox(height: 14),
        _Reach(stop.stop),
      ],
    );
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
      shape: RoundedRectangleBorder(borderRadius: context.shape.control),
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

/// ثلاث طرق إليه، بأيقونة فوق الاسم
class _Reach extends StatelessWidget {
  const _Reach(this.stop);
  final CourierStop stop;

  @override
  Widget build(BuildContext context) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        for (final (icon, label, to, mode) in [
          (
            LucideIcons.phone,
            'اتصال',
            Uri(scheme: 'tel', path: stop.phone),
            LaunchMode.platformDefault,
          ),
          (LucideIcons.mapPin, 'خريطة', mapTo(stop), LaunchMode.externalApplication),
          (LucideIcons.messageCircle, 'واتساب', whatsAppTo(stop), LaunchMode.externalApplication),
        ])
          Expanded(
            child: Material(
              color: context.palette.tint,
              borderRadius: context.shape.control,
              clipBehavior: Clip.antiAlias,
              child: MergeSemantics(
                child: Semantics(
                  button: true,
                  child: InkWell(
                    onTap: () => launchUrl(to, mode: mode),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 66),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        spacing: 4,
                        children: [
                          Icon(icon, size: 22, color: context.palette.link),
                          Text(
                            label,
                            style: Texts.body.copyWith(
                              fontSize: 15,
                              fontWeight: FontWeight.w600,
                              color: context.palette.link,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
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
