import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import '../printing/print_screen.dart';
import '../session/me.dart';
import '../shipments/order_row.dart';
import '../shipments/pay_lines.dart';

/// ما حُفظ الآن: عند السيرفر برقمه، أو في الهاتف حتى يعود الإنترنت
typedef JustSaved = ({String name, int? storeId, OwnShipment? shipment});

/// بعد الحفظ: أين الطلب، وما الذي بقي. كان التاجر لا يعرف هل أُرسل أم بقي عنده،
/// فهنا جملة واحدة تقولها، وزر واحد للخطوة التالية
class SavedStep extends ConsumerStatefulWidget {
  const SavedStep(
    this.saved, {
    super.key,
    required this.entered,
    required this.onNext,
    required this.onLater,
  });
  final JustSaved saved;

  /// ما أدخله الآن وما زال يراه، الأحدث أولاً
  final List<OwnShipment> entered;
  final VoidCallback onNext;

  /// يترك الإضافة إلى ما يقصده
  final ValueChanged<String> onLater;

  @override
  ConsumerState<SavedStep> createState() => _SavedStepState();
}

class _SavedStepState extends ConsumerState<SavedStep> {
  late bool _isPrinted = widget.saved.shipment?.isPrinted ?? false;

  Future<void> _print(String number) async {
    final isPrinted = await openPrint(context, [number]);
    if (mounted && isPrinted) setState(() => _isPrinted = true);
  }

  @override
  Widget build(BuildContext context) {
    final (:name, :storeId, :shipment) = widget.saved;
    final now = ref.watch(nowProvider);
    final handsOver = now.can(MemberPower.shipmentsHandover);
    final place = handsOver && shipment != null
        ? ref
              .watch(handoverWorkProvider)
              .value
              ?.places
              .where((one) => one.storeId == storeId)
              .firstOrNull
        : null;
    final pickup = place?.pickup;
    final next = AppButton(
      'طلب آخر',
      icon: LucideIcons.plus,
      kind: ButtonKind.plain,
      onPressed: widget.onNext,
    );
    return AppScreen(
      isBlue: true,
      title: shipment == null ? 'لا إنترنت الآن' : 'طلب رقم ${shipment.number}',
      footer: [
        if (shipment != null && !_isPrinted)
          AppButton(
            'اطبع الملصق',
            icon: LucideIcons.printer,
            kind: ButtonKind.gold,
            onPressed: () => _print(shipment.number),
          )
        else if (shipment != null && handsOver)
          AppButton(
            pickup == null
                ? 'اطلب المندوب (${countOrders(place?.ready ?? 1)})'
                : 'افتح موعد المندوب',
            icon: LucideIcons.bike,
            kind: ButtonKind.gold,
            onPressed: () => widget.onLater(handPath(storeId)),
          ),
        Row(
          spacing: 10,
          children: [
            Expanded(child: next),
            Expanded(
              child: AppButton(
                'لاحقاً',
                kind: ButtonKind.plain,
                onPressed: () => widget.onLater('/'),
              ),
            ),
          ],
        ),
      ],
      children: [
        Milestone(
          'حُفظ طلب $name',
          stamp: shipment == null ? const Stamp.waiting() : const Stamp(),
          text: shipment == null
              ? 'في هاتفك الآن. يُرسل إلينا وحده عندما يعود الإنترنت.'
              : pickup != null && _isPrinted
              ? 'الطلب عندك الآن، ويأخذه المندوب مع غيره'
              : 'الطلب عندك الآن، ولم يُرسل بعد',
        ),
        AppCard(children: [NumberedSteps(_steps(shipment, pickup, handsOver: handsOver))]),
        if (shipment case final order? when now.can(MemberPower.feeRead))
          AppCard(
            children: [PayLines(pays: order.codAmount, fee: order.fee, net: order.net)],
          ),
        if (widget.entered.length > 1) ...[
          SectionTitle('أضفتها الآن (${formatNumber(widget.entered.length)})', isOnHero: true),
          AppCard.rows([for (final one in widget.entered.take(_most)) SavedItem(one)]),
        ],
      ],
    );
  }

  static const _most = 5;

  List<NumberedStep> _steps(
    OwnShipment? shipment,
    OwnPickup? pickup, {
    required bool handsOver,
  }) => [
    NumberedStep('كتبت الطلب', state: StepMark.done, note: shipment == null ? 'في هاتفك' : null),
    NumberedStep(
      'اطبع ملصقه والصقه',
      state: _isPrinted
          ? StepMark.done
          : shipment == null
          ? StepMark.later
          : StepMark.now,
      note: _isPrinted
          ? 'طُبع'
          : shipment == null
          ? 'بعد أن يعود الإنترنت'
          : 'حتى يعرف المندوب لمن الطلب',
    ),
    NumberedStep(
      'المندوب يأخذه منك',
      state: _isPrinted && pickup == null && handsOver ? StepMark.now : StepMark.later,
      note: switch (pickup) {
        _ when !handsOver => 'يطلبه من يسلّم الطلبات عندكم',
        null => 'لم تطلب المندوب بعد',
        final pickup => '${pickupText(pickup)}. هذا الطلب ضمنه.',
      },
    ),
  ];
}

/// ما أضافه الآن: يفتحه، أو ينسخ رقمه ليرسله. لا ينسخ بيانات الزبون معه
class SavedItem extends StatelessWidget {
  const SavedItem(this.shipment, {super.key});
  final OwnShipment shipment;

  Future<void> _copy(BuildContext context) async {
    try {
      await Clipboard.setData(ClipboardData(text: shipment.number));
      if (context.mounted) showToast(context, 'نُسخ رقم الطلب');
    } on PlatformException {
      if (context.mounted) showToast(context, 'تعذّر النسخ. حدّد الرقم وانسخه بيدك');
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LineRow(
          title: shipment.recipientName ?? 'طلب',
          note: placeText(shipment.governorate, shipment.areaName),
          label: priceText(shipment.codAmount),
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
