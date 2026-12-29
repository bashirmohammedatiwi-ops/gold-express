import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/order_row.dart';

import 'step_frame.dart';

/// ما حُفظ الآن: عند السيرفر برقمه، أو في الهاتف حتى يعود الإنترنت
typedef JustSaved = ({String name, String place, OwnShipment? shipment});

/// لمحة أنها حُفظت، ثم هاتف التالية وحده. لمسة على الشاشة تتخطاها
class SavedStep extends StatefulWidget {
  const SavedStep(this.saved, {super.key, required this.count, required this.onNext, this.onDone});
  final JustSaved saved;
  final int count;
  final VoidCallback onNext;

  /// غائب لمن لا يطلب المندوب
  final VoidCallback? onDone;

  @override
  State<SavedStep> createState() => _SavedStepState();
}

class _SavedStepState extends State<SavedStep> {
  static const _glance = Duration(milliseconds: 1200);
  late final Timer _moving = Timer(_glance, () => _leave(widget.onNext));
  bool _leaving = false;

  void _leave(VoidCallback action) {
    if (_leaving) return;
    _leaving = true;
    _moving.cancel();
    action();
  }

  @override
  void initState() {
    super.initState();
    _moving;
  }

  @override
  void dispose() {
    _moving.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final (:name, :place, :shipment) = widget.saved;
    final muted = Texts.small.copyWith(color: context.palette.muted);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => _leave(widget.onNext),
      child: StepFrame(
        at: 2,
        footer: [
          Text(
            'هاتف الشحنة التالية يُفتح وحده',
            textAlign: TextAlign.center,
            style: Texts.small.copyWith(color: Palette.onHeroMuted),
          ),
          if (widget.onDone case final onDone?)
            AppButton(
              'أنهيت (${widget.count})، اطبعها واطلب المندوب',
              kind: ButtonKind.plain,
              onPressed: () => _leave(onDone),
            ),
        ],
        children: [
          Center(
            child: shipment == null
                ? const Stamp.waiting()
                : const Stamp.of(LucideIcons.check, tone: Tone.warn),
          ),
          Semantics(
            liveRegion: true,
            child: Ticket(
              stub: Wrap(
                alignment: WrapAlignment.spaceBetween,
                spacing: 12,
                children: [
                  Text(shipment?.number ?? 'في هاتفك، وتُرسل وحدها', style: muted),
                  if (shipment?.net case final net? when net > 0)
                    Text(
                      'يصلك ${formatNumber(net)}',
                      style: Texts.strong.copyWith(color: context.palette.good),
                    ),
                ],
              ),
              children: [
                Text('حُفظت $name', style: Texts.title),
                Text(shipment == null ? 'لا إنترنت الآن' : place, style: muted),
              ],
            ),
          ),
          if (widget.count > 0)
            AppCard(
              children: [
                Row(
                  children: [
                    const Expanded(child: Text('أدخلتها الآن', style: Texts.strong)),
                    Text('${widget.count}', style: Texts.title),
                  ],
                ),
              ],
            ),
        ],
      ),
    );
  }
}

/// يبقى الرقم متاحًا بعد انقضاء لمحة الحفظ ولا ينسخ بيانات الزبون معه.
class SavedItem extends StatelessWidget {
  const SavedItem(this.shipment, {super.key});
  final OwnShipment shipment;

  Future<void> _copy(BuildContext context) async {
    try {
      await Clipboard.setData(ClipboardData(text: shipment.number));
      if (context.mounted) showToast(context, 'نُسخ رقم الشحنة');
    } on PlatformException {
      if (context.mounted) showToast(context, 'تعذّر النسخ. حدّد الرقم وانسخه يدويًا');
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LineRow(
          title: shipment.recipientName ?? 'شحنة',
          note: placeText(shipment.governorate, shipment.areaName),
          label: shipment.codAmount == 0 ? 'مدفوعة' : formatNumber(shipment.codAmount),
          onTap: () => context.push('/orders/${shipment.number}'),
        ),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 8,
          runSpacing: 4,
          children: [
            SelectableText(shipment.number, textDirection: TextDirection.ltr, style: Texts.strong),
            AppButton(
              'انسخ الرقم',
              icon: LucideIcons.copy,
              isSmall: true,
              kind: ButtonKind.plain,
              onPressed: () => _copy(context),
            ),
          ],
        ),
      ],
    ),
  );
}
