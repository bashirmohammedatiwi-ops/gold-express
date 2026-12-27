import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../amounts/amount_ask_card.dart';
import '../amounts/amount_row.dart';
import '../handovers/print_labels.dart';
import '../scan/parcel_photo.dart';
import '../session/me.dart';
import 'asking_change.dart';
import 'forget_customer.dart';
import 'more_visits.dart';
import 'order_row.dart';
import 'shipment_changes.dart';
import 'shipment_data.dart';

/// من فُتحت له من قائمة يعود إليها، ومن فتحها برابط يعود إلى شحناته
void backToOrders(BuildContext context) => context.canPop() ? context.pop() : context.go('/orders');

/// ملف الشحنة: أين هي الآن، وبياناتها، وما تستطيع فعله بها
class OrderScreen extends ConsumerWidget {
  const OrderScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = shipmentProvider(number);
    final found = ref.watch(provider);
    final shipment = found.value;
    final customerText = shipment?.customerText;
    return AppScreen(
      title: shipment?.recipientName ?? 'الشحنة',
      onBack: () => backToOrders(context),
      actions: [
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-shipment', filters: {'number': number}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      footer: [
        if (shipment?.mayReport ?? false)
          AppButton(
            'عندي مشكلة',
            kind: ButtonKind.plain,
            onPressed: () => context.push('/orders/$number/problem'),
          ),
        if (customerText != null)
          AppButton(
            'أرسل الحالة للزبون',
            icon: LucideIcons.send,
            onPressed: () => SharePlus.instance.share(ShareParams(text: customerText)),
          ),
      ],
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (shipment) => _Details(shipment),
        ),
      ],
    );
  }
}

class _Details extends ConsumerWidget {
  const _Details(this.shipment);
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context, WidgetRef ref) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      _Now(shipment),
      if (shipment.amount.ask case final ask?) AmountAskCard(ask, isFirst: true),
      if (shipment.changeOf(ChangeKind.cancel) case final stop?) ChangeNote(shipment, stop),
      AppCard.rows([
        ChangeableRow(
          shipment,
          ChangeKind.address,
          label: 'العنوان',
          title: placeText(shipment.governorate, shipment.areaName),
          detail: shipment.address,
        ),
        ChangeableRow(
          shipment,
          ChangeKind.phone,
          label: 'الهاتف',
          title: formatPhone(shipment.recipientPhone),
          action: _CallButton(shipment.recipientPhone),
        ),
        if (shipment.recipientPhone2 case final phone?)
          ChangeableRow(
            shipment,
            ChangeKind.phone2,
            label: 'رقم بديل',
            title: formatPhone(phone),
            action: _CallButton(phone),
          ),
        if (shipment.postponedTo != null || shipment.optionOf(ChangeKind.date) != null)
          ChangeableRow(
            shipment,
            ChangeKind.date,
            label: 'الموعد',
            title: switch (shipment.postponedTo) {
              final day? => formatDay(day),
              null => 'أقرب يوم عمل',
            },
          ),
        AmountRow(shipment),
        for (final (label, text) in [
          (
            'قيمة البضاعة',
            switch (shipment.declaredValue) {
              final value? => formatNumber(value),
              null => null,
            },
          ),
          ('المحتوى', shipment.description),
          ('المتجر', shipment.storeName),
          ('رقم الوصل عندك', shipment.reference),
          ('رقمها القديم', shipment.oldNumber),
        ])
          if (text != null) LineRow(label: label, title: text),
        if (shipment.notes != null || shipment.optionOf(ChangeKind.note) != null)
          ChangeableRow(
            shipment,
            ChangeKind.note,
            label: 'ملاحظة للمندوب',
            title: shipment.notes ?? 'لا توجد',
          ),
        if (ref.watch(nowProvider).can(MemberPower.changesRequest))
          LineRow(
            title: 'اطلب تغييراً بكلامك',
            onTap: () => context.push('/help/write?number=${shipment.number}'),
          ),
      ]),
      if ((shipment.fee, shipment.net) case (final fee?, final net?))
        AppCard(
          spacing: 4,
          children: [
            AmountLine('أجرة التوصيل', fee),
            if (net > 0) AmountLine('يصلك بعد التسليم', net, isMain: true),
          ],
        ),
      if (shipment.mayPrint) PrintLabels({'numbers': shipment.number}),
      ParcelPhotos(shipment),
      if (shipment.mayEdit) _BeforePickup(shipment),
      MoreVisits(shipment),
      Disclosure(
        'الحركات ورقم الشحنة',
        children: [
          AppCard.rows([
            LineRow(label: 'رقمها', title: shipment.number),
            for (final step in shipment.steps.reversed)
              LineRow(title: step.title, note: [formatMoment(step.at), ?step.by].join('، ')),
          ]),
          ForgetCustomer(shipment),
        ],
      ),
    ],
  );
}

class _Now extends StatelessWidget {
  const _Now(this.shipment);
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) => AppCard(
    children: [
      Row(children: [Pill(shipment.title, tone: shipment.tone.pill)]),
      Text(switch (shipment) {
        OwnShipment(:final postponedTo?) => 'موعدها ${formatDay(postponedTo)}.',
        OwnShipment(:final courierName?) =>
          'عند المندوب $courierName، ${formatMoment(shipment.statusChangedAt)}.',
        _ => '${formatMoment(shipment.statusChangedAt)}.',
      }, style: Texts.strong),
    ],
  );
}

class _CallButton extends StatelessWidget {
  const _CallButton(this.phone);
  final String phone;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: 'اتصل',
    icon: Icon(LucideIcons.phone, size: 21, color: context.palette.link),
    onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
  );
}

/// قبل أن نستلمها يعدّلها ويلغيها بنفسه، بلا سؤال أحد
class _BeforePickup extends ConsumerStatefulWidget {
  const _BeforePickup(this.shipment);
  final OwnShipment shipment;

  @override
  ConsumerState<_BeforePickup> createState() => _BeforePickupState();
}

class _BeforePickupState extends ConsumerState<_BeforePickup> with Submitting {
  Future<void> _ask() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'تلغي هذه الشحنة؟',
      child: Column(
        spacing: 10,
        children: [
          AppButton(
            'نعم، ألغها',
            kind: ButtonKind.danger,
            onPressed: () => Navigator.pop(context, true),
          ),
          AppButton('لا', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
        ],
      ),
    );
    if (isSure ?? false) await _cancel();
  }

  Future<void> _cancel() async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/shipments/${widget.shipment.number}/cancel'),
    );
    if (!mounted) return;
    refreshShipments(ref);
    if (isDone) showToast(context, 'أُلغيت');
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      ?failureNotice,
      Row(
        spacing: 10,
        children: [
          Expanded(
            child: AppButton(
              'عدّلها',
              icon: LucideIcons.pencil,
              kind: ButtonKind.plain,
              onPressed: () => context.push('/orders/${widget.shipment.number}/edit'),
            ),
          ),
          Expanded(
            child: AppButton('ألغها', kind: ButtonKind.danger, isBusy: isBusy, onPressed: _ask),
          ),
        ],
      ),
    ],
  );
}
