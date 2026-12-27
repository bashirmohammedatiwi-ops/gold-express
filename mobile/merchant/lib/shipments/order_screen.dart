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
import '../session/me.dart';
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
    final provider = shipmentProvider(number);
    final found = ref.watch(provider);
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
      footer: shipment == null
          ? const []
          : _buttons(context, shipment, mayWrite: now.can(MemberPower.changesRequest)),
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
              OrderFacts(shipment),
              AppButton(
                shipment.photos.isEmpty && !shipment.mayPhoto
                    ? 'الحركات ورقم الشحنة'
                    : 'الحركات والرقم وصورة الطرد',
                icon: LucideIcons.history,
                kind: ButtonKind.plain,
                onPressed: () => context.push('/orders/$number/moves'),
              ),
            ],
          ),
        ),
      ],
    );
  }

  /// زران متجاوران على الأكثر: التعديل، ثم ما يليق بحالها
  List<Widget> _buttons(BuildContext context, OwnShipment shipment, {required bool mayWrite}) {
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
      else if (shipment.mayReport)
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
      _ when MediaQuery.textScalerOf(context).scale(1) > 1.3 => buttons,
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
    final muted = Texts.small.copyWith(color: context.palette.muted);
    // ما لم يعد يمشي إلى الزبون لا نعد صاحبه بمال منه
    final getsMoney = stage != null && net != null && net > 0;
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
        Text(
          stateText(shipment),
          style: Texts.strong.copyWith(color: shipment.tone.textColor(context.palette)),
        ),
        const SizedBox(height: 10),
        StageLine(stage, showsNames: true),
      ],
    );
  }
}
