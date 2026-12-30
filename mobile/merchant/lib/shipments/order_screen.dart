import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import '../amounts/amount_ask_card.dart';
import '../changes/asking_change.dart';
import '../changes/change_note.dart';
import '../changes/what_changes_screen.dart';
import '../handovers/print_labels.dart';
import '../help/help_data.dart';
import '../session/me.dart';
import 'order_copy.dart';
import 'order_facts.dart';
import 'order_row.dart';
import 'shipment_data.dart';

/// من فُتحت له من قائمة يعود إليها، ومن فتحها برابط يعود إلى شحناته
void backToOrders(BuildContext context) => context.canPop() ? context.pop() : context.go('/orders');

/// ملف الشحنة: وصل فيه أين هي وما يصل صاحبها، ثم بياناتها، وما يفعله بها أسفلها
class OrderScreen extends ConsumerWidget {
  const OrderScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (now.isActivating || !now.can(MemberPower.shipmentsRead)) {
      return AppScreen(
        title: 'الشحنة',
        onBack: () => context.canPop() ? context.pop() : context.go('/'),
        children: const [Notice('هذه الشحنة غير متاحة في حسابك الحالي.')],
      );
    }
    final provider = shipmentProvider(number);
    final found = ref.watch(provider);
    if (found.error case ApiFailure(status: 401 || 403 || 404)) {
      return AppScreen(
        title: 'الشحنة',
        onBack: () => backToOrders(context),
        children: const [Notice('هذه الشحنة غير متاحة في حسابك الحالي.')],
      );
    }
    final shipment = found.value;
    return AppScreen(
      title: shipment?.recipientName ?? 'الشحنة',
      subtitle: shipment == null ? null : placeText(shipment.governorate, shipment.areaName),
      isBlue: true,
      onBack: () => backToOrders(context),
      actions: [
        if (shipment?.customerText case final text?)
          HeaderAction(
            LucideIcons.share2,
            'أرسل الحالة للزبون',
            () => SharePlus.instance.share(ShareParams(text: text)),
          ),
        if (now.can(MemberPower.exportsDownload))
          DownloadAction('my-shipment', filters: {'number': number}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      footer: shipment == null ? const [] : _buttons(context, shipment, now),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (shipment) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              if (shipment.amount.ask case final ask?) AmountAskCard(ask, isFirst: true),
              _State(shipment),
              for (final change in shipment.changes) ChangeNote(shipment, change),
              AppButton(
                shipment.photos.isEmpty && !shipment.mayPhoto
                    ? 'الحركات ورقم الشحنة'
                    : 'الحركات والرقم وصورة الطرد',
                icon: LucideIcons.history,
                kind: ButtonKind.plain,
                onPressed: () => context.push('/orders/$number/moves'),
              ),
              OrderFacts(shipment),
              if (now.can(MemberPower.ticketsOpen) && (!shipment.mayReport || shipment.mayPrint))
                AppCard.rows([
                  LineRow(
                    title: 'طلبات هذه الشحنة',
                    note: 'تابع طلباً سابقاً أو اكتب لفريق الدعم',
                    mark: const DiamondIcon(LucideIcons.headset),
                    onTap: () => context.push('/orders/$number/problem'),
                  ),
                ]),
            ],
          ),
        ),
      ],
    );
  }

  /// زران متجاوران على الأكثر: التعديل، ثم ما يليق بحالها
  List<Widget> _buttons(BuildContext context, OwnShipment shipment, MemberNow now) {
    final mayWrite = now.can(MemberPower.changesRequest);
    final edits = switch (shipment) {
      OwnShipment(mayEdit: true) => '/orders/$number/edit',
      _ when mayChange(shipment, mayWrite: mayWrite) => changesPath(number),
      _ => null,
    };
    final buttons = [
      if (edits != null)
        AppButton(
          'عدّلها',
          icon: LucideIcons.pencil,
          // الذهبي لبطاقة الموافقة إذا ظهرت
          kind: shipment.amount.ask == null ? ButtonKind.gold : ButtonKind.plain,
          onPressed: () => context.push(edits),
        )
      // ما لا يُعدَّل يُكتب عنه، في كل حال
      else if (mayWrite)
        AppButton(
          'اكتب طلبك عنها',
          icon: LucideIcons.penLine,
          kind: ButtonKind.plain,
          onPressed: () => context.push('/help/write?number=$number'),
        ),
      if (shipment.mayPrint)
        PrintLabels({'numbers': number})
      else if (shipment.mayReport && now.mayReport(OwnProblem.late))
        AppButton(
          'عندي مشكلة',
          icon: LucideIcons.triangleAlert,
          kind: ButtonKind.plain,
          onPressed: () => context.push('/orders/$number/problem'),
        ),
    ];
    return switch (buttons) {
      [] => const [],
      [final only] => [only],
      // خط كبير يقطع الكلمات في نصف العرض
      _
          when MediaQuery.textScalerOf(context).scale(1) > 1.3 ||
              MediaQuery.sizeOf(context).width < 350 =>
        buttons,
      _ => [
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          spacing: 10,
          children: [for (final button in buttons) Expanded(child: button)],
        ),
      ],
    };
  }
}

/// أين هي الآن، وفي الكعب ما يصل صاحبها منها
class _State extends StatelessWidget {
  const _State(this.shipment);
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:stage, :codAmount, :fee, :net, :amount) = shipment;
    final muted = Texts.small.copyWith(color: context.palette.muted, fontWeight: FontWeight.w700);
    // ما لم يعد يمشي إلى الزبون لا نعد صاحبه بمال منه
    final hasStage = stage != null && stage != OwnStage.unknown;
    final getsMoney = hasStage && net != null && net > 0;
    return Ticket(
      stub: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (getsMoney)
            StubAmount(stage == OwnStage.done ? 'يصلك' : 'يصلك بعد التسليم', formatNumber(net))
          else
            StubAmount(
              // لا يُفهم أنه مال قادم من شحنة رجعت أو أُلغيت
              stage == null ? 'كان على الزبون' : 'من الزبون',
              priceText(codAmount),
              color: stage == null ? context.palette.muted : null,
            ),
          if (fee != null)
            Text(
              [
                if (getsMoney) 'من الزبون ${formatNumber(codAmount)}',
                'أجرة التوصيل ${formatNumber(fee)}',
              ].join('، و'),
              style: muted,
            ),
          // البطاقة فوقه أو سطر التغيير تحته يقولان الطلب نفسه
          if (amount.text case final text?
              when amount.ask == null && shipment.changeOf(ChangeKind.amount) == null)
            Text(
              text,
              style: Texts.body.copyWith(
                color: amount.tone.textColor(context.palette),
                fontWeight: FontWeight.w600,
              ),
            ),
        ],
      ),
      children: [
        _ShipmentNumber(shipment.number),
        const SizedBox(height: 12),
        _StatusBanner(shipment),
        if (hasStage) ...[
          const SizedBox(height: 12),
          if (MediaQuery.textScalerOf(context).scale(1) > 1.3)
            Text(stage.label, style: Texts.strong),
          StageLine(stage, showsNames: true),
        ],
      ],
    );
  }
}

class _StatusBanner extends StatelessWidget {
  const _StatusBanner(this.shipment);
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final fill = switch (shipment.tone) {
      OwnTone.good => palette.goodWash,
      OwnTone.bad => palette.badWash,
      OwnTone.returning => palette.backWash,
      OwnTone.moving || OwnTone.waiting => palette.goldWash,
      OwnTone.plain || OwnTone.unknown => palette.wash,
    };
    final color = shipment.tone.textColor(palette);
    return DecoratedBox(
      decoration: BoxDecoration(color: fill, borderRadius: Shape.control),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          spacing: 10,
          children: [
            Diamond(side: 10, color: color),
            Expanded(
              child: Text(stateText(shipment), style: Texts.strong.copyWith(color: color)),
            ),
          ],
        ),
      ),
    );
  }
}

class _ShipmentNumber extends StatelessWidget {
  const _ShipmentNumber(this.number);
  final String number;

  @override
  Widget build(BuildContext context) {
    final label = Text(
      'رقم الشحنة',
      style: Texts.small.copyWith(color: context.palette.muted, fontWeight: FontWeight.w700),
    );
    final code = Text(number, textDirection: TextDirection.ltr, style: Texts.title);
    final copy = OrderCopy('رقم الشحنة', number);
    if (MediaQuery.textScalerOf(context).scale(1) > 1.3) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: label),
              copy,
            ],
          ),
          code,
        ],
      );
    }
    return Row(
      spacing: 8,
      children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [label, code]),
        ),
        copy,
      ],
    );
  }
}
