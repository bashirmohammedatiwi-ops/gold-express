import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/order_row.dart';
import '../shipments/order_screen.dart';
import '../shipments/shipment_data.dart';
import 'asking_change.dart';

String changesPath(String number) => '/orders/$number/changes';

/// هل بقي ما يُطلب تغييره بعد أن استلمناها. ومن يطلب يكتب بكلامه ما دامت في الطريق
bool mayChange(OwnShipment shipment, {required bool mayWrite}) =>
    mayWrite &&
        const {OwnStage.taken, OwnStage.stored, OwnStage.courier}.contains(shipment.stage) ||
    shipment.amount.mayAsk ||
    shipment.options.any((option) => shipment.optionOf(option.kind) != null);

const _rows = [
  (ChangeKind.amount, LucideIcons.banknote, 'المبلغ'),
  (ChangeKind.address, LucideIcons.mapPin, 'العنوان'),
  (ChangeKind.date, LucideIcons.calendarClock, 'الموعد'),
  (ChangeKind.note, LucideIcons.messageSquare, 'ملاحظة للمندوب'),
  (ChangeKind.phone, LucideIcons.phone, 'الهاتف'),
  (ChangeKind.phone2, LucideIcons.phone, 'رقم بديل'),
];

/// بعد أن استلمناها: ماذا يتغير؟ كل شيء شاشته، وما لا يتغير الآن يقول لماذا
class WhatChangesScreen extends ConsumerStatefulWidget {
  const WhatChangesScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<WhatChangesScreen> createState() => _WhatChangesScreenState();
}

class _WhatChangesScreenState extends ConsumerState<WhatChangesScreen>
    with Submitting, AskingChange {
  Future<void> _open(ChangeKind kind) async {
    final isDone = await context.push<bool>('${changesPath(widget.number)}/${kind.code}');
    if (mounted && (isDone ?? false)) backToOrders(context);
  }

  Future<void> _stop(OwnShipment shipment, String? why) async {
    final isSure = await showSheet<bool>(
      context,
      title: 'نوقفه ونرجعه إليك؟',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          Text(inOrderWords(why ?? 'يرجع إليك مع الرواجع.'), style: Texts.body),
          AppButton(
            'نعم، أرجعوه',
            kind: ButtonKind.danger,
            onPressed: () => Navigator.pop(context, true),
          ),
          AppButton('لا', kind: ButtonKind.plain, onPressed: () => Navigator.pop(context)),
        ],
      ),
    );
    if (!(isSure ?? false)) return;
    final isDone = await askChange(shipment, ChangeKind.cancel, null);
    if (mounted && isDone) backToOrders(context);
  }

  @override
  Widget build(BuildContext context) {
    final provider = shipmentProvider(widget.number);
    final found = ref.watch(provider);
    final shipment = found.value;
    return AppScreen(
      title: 'ماذا يتغير؟',
      subtitle: shipment == null
          ? null
          : '${shipment.recipientName ?? shipment.number}، ${inOrderWords(shipment.title)}',
      onBack: () => backToOrders(context),
      children: [Loaded(found, onRetry: () => ref.invalidate(provider), builder: _choices)],
    );
  }

  Widget _choices(OwnShipment shipment) {
    final stop = shipment.optionOf(ChangeKind.cancel);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows([
          for (final (kind, icon, label) in _rows) ?_row(shipment, kind, DiamondIcon(icon), label),
          if (ref.watch(nowProvider).can(MemberPower.changesRequest))
            LineRow(
              title: 'شيء آخر',
              note: 'اكتبه بكلامك، ويقرأه موظف المتابعة',
              mark: const DiamondIcon(LucideIcons.penLine),
              onTap: () => context.push('/help/write?number=${shipment.number}'),
            ),
        ]),
        ?failureNotice,
        if (stop != null)
          AppButton(
            'أرجعوا الطلب إليّ',
            icon: LucideIcons.x,
            kind: ButtonKind.danger,
            isBusy: isBusy,
            onPressed: () => _stop(shipment, stop.why),
          ),
      ],
    );
  }

  /// null لما ليس له أن يغيّره أصلاً
  Widget? _row(OwnShipment shipment, ChangeKind kind, Widget mark, String label) {
    final waiting = shipment.changeOf(kind);
    final isOpen = kind == ChangeKind.amount
        ? shipment.amount.mayAsk
        : shipment.optionOf(kind) != null;
    final option = shipment.options.where((one) => one.kind == kind).firstOrNull;
    if (!isOpen && waiting == null && option == null) return null;
    return LineRow(
      title: label,
      note: isOpen ? _nowIn(shipment, kind) : _said(waiting?.text ?? option?.why),
      mark: mark,
      onTap: isOpen ? () => _open(kind) : null,
    );
  }
}

String? _said(String? text) => text == null ? null : inOrderWords(text);

String _nowIn(OwnShipment shipment, ChangeKind kind) => switch (kind) {
  ChangeKind.amount => priceText(shipment.codAmount),
  ChangeKind.address => '${shipment.address}، ${shipment.areaName ?? shipment.governorate.label}',
  ChangeKind.date => switch (shipment.postponedTo) {
    final day? => formatDay(day),
    null => 'أقرب يوم عمل',
  },
  ChangeKind.note => shipment.notes ?? 'لا توجد',
  ChangeKind.phone => formatPhone(shipment.recipientPhone),
  _ => switch (shipment.recipientPhone2) {
    final phone? => formatPhone(phone),
    null => 'لا يوجد',
  },
};
