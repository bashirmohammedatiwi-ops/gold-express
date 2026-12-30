import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData, PlatformException;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/tasks.dart';
import '../session/me.dart';
import '../shipments/order_row.dart';
import '../shipments/order_screen.dart';
import '../shipments/shipment_data.dart';
import 'paper_screen.dart';
import 'parcel_photo.dart';

/// طرد في يده ويريد أن يعرف لمن هو وأين وصل: يمسحه بدل أن يكتب رقمه
class FindScreen extends ConsumerWidget {
  const FindScreen({super.key});

  Future<String> _find(BuildContext context, WidgetRef ref, String code) async {
    final memberId = ref.read(nowProvider).memberId;
    final found = Paged.fromJson(
      await ref.read(apiProvider).get('/merchant-app/shipments', {'code': code}),
      OwnShipmentRow.fromJson,
    ).items;
    if (!context.mounted || ref.read(nowProvider).memberId != memberId) return '';
    if (found.isEmpty) {
      throw const ApiFailure(404, 'unknown_code', 'لا توجد لك شحنة بهذا الرقم');
    }
    if (found.length > 1) {
      // رقم وصله على أكثر من شحنة، ورقمنا على واحدة
      throw ApiFailure(409, 'choose_parcel', 'هذا الرقم لأكثر من شحنة', const {}, [
        for (final one in found)
          ParcelChoice(
            code: one.number,
            number: one.number,
            recipientName: one.recipientName,
            merchantName: null,
            branchName: null,
          ),
      ]);
    }
    final shipment = found.single;
    // الكاميرا تنتظر حتى يُغلقها، فلا تُفتح ورقة فوق ورقة
    final opens = await showSheet<bool>(
      context,
      title: shipment.recipientName ?? shipment.number,
      child: _Found(shipment),
    );
    if (!context.mounted || ref.read(nowProvider).memberId != memberId) return '';
    if (opens ?? false) {
      // يعود من ملفها إلى قائمته، لا إلى كاميرا مفتوحة
      context.pushReplacement('/orders/${shipment.number}');
    }
    return shipment.recipientName ?? shipment.number;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsRead) || now.isActivating) {
      return AppScreen(
        title: 'امسح شحنة',
        onBack: () => context.canPop() ? context.pop() : context.go('/'),
        children: const [Notice('المسح متاح لمن يستطيع قراءة الشحنات.', tone: Tone.neutral)],
      );
    }
    return AppScreen(
      key: ValueKey(now.memberId),
      title: 'امسح شحنة',
      isBlue: true,
      onBack: () => backToOrders(context),
      footer: [
        if (mayCheckPapers(now))
          AppButton(
            'جرد الوصولات',
            kind: ButtonKind.plain,
            icon: LucideIcons.clipboardCheck,
            onPressed: () => context.pushReplacement(papersPath),
          ),
        if (now.can(MemberPower.shipmentsHandover))
          AppButton(
            'جهّز ما يأخذه المندوب',
            icon: LucideIcons.packageCheck,
            kind: ButtonKind.plain,
            onPressed: () => context.push(batchPath(null)),
          ),
      ],
      children: [
        LabelReader(
          mayWrite: true,
          hint: 'وجّه الكاميرا إلى ملصق الشحنة أو إلى رقم الوصل.',
          onRead: (code) => _find(context, ref, code),
        ),
      ],
    );
  }
}

/// التي مسحها: أين هي، وصورتها قبل أن نستلمها بلا مرور بملفها
class _Found extends ConsumerWidget {
  const _Found(this.shipment);
  final OwnShipmentRow shipment;

  Future<void> _copy(BuildContext context) async {
    try {
      await Clipboard.setData(ClipboardData(text: shipment.number));
      if (context.mounted) showToast(context, 'نُسخ رقم الشحنة');
    } on PlatformException {
      if (context.mounted) showToast(context, 'تعذّر النسخ. حدّد الرقم وانسخه يدويًا');
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final OwnShipmentRow(:number, :recipientName, :governorate, :areaName) = shipment;
    final palette = context.palette;
    final detail = ref.watch(shipmentProvider(number));
    final file = detail.hasError ? null : detail.value;
    final parcel = shipment.parcel;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        Wrap(
          spacing: 12,
          runSpacing: 6,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            SelectableText('شحنة $number', style: Texts.strong),
            AppButton(
              'انسخ الرقم',
              icon: LucideIcons.copy,
              isSmall: true,
              kind: ButtonKind.plain,
              onPressed: () => _copy(context),
            ),
          ],
        ),
        if (shipment.reference case final reference?
            when reference.isNotEmpty && reference != number)
          Text('وصل $reference', style: Texts.body),
        if (parcel != null || shipment.fragile)
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              if (parcel != null) Pill('الطرد ${parcel.no} من ${parcel.of}', tone: PillTone.plain),
              if (shipment.fragile) const Pill('قابل للكسر', tone: PillTone.moving),
            ],
          ),
        Text(
          '${placeText(governorate, areaName)}، ${priceText(shipment.codAmount)}',
          style: Texts.body.copyWith(color: palette.muted),
        ),
        Text(shipment.title, style: Texts.strong.copyWith(color: shipment.tone.textColor(palette))),
        StageLine(shipment.stage, showsNames: true),
        AppButton('افتحها', kind: ButtonKind.gold, onPressed: () => Navigator.pop(context, true)),
        if (file?.mayPhoto ?? false) TakeParcelPhoto(number, name: recipientName ?? number),
        AppButton('امسح غيرها', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
      ],
    );
  }
}
