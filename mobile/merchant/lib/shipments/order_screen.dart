import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../amounts/amount_ask_card.dart';
import '../changes/change_note.dart';
import '../session/me.dart';
import 'order_actions.dart';
import 'order_copy.dart';
import 'order_customer.dart';
import 'order_facts.dart';
import 'order_money.dart';
import 'order_where.dart';
import 'pay_lines.dart';
import 'shipment_data.dart';

/// من فُتح له من قائمة يعود إليها، ومن فتحه برابط يعود إلى طلباته
void backToOrders(BuildContext context) => context.canPop() ? context.pop() : context.go('/orders');

/// صفحة الطلب: أين هو وما عليه الآن، ثم المبلغ، ثم الزبون، ثم كل ما يُعمل به، ثم بياناته
class OrderScreen extends ConsumerWidget {
  const OrderScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final provider = shipmentProvider(number);
    final isAllowed = !now.isActivating && now.can(MemberPower.shipmentsRead);
    final found = isAllowed ? ref.watch(provider) : null;
    final isHidden = switch (found?.error) {
      ApiFailure(status: 401 || 403 || 404) => true,
      _ => false,
    };
    if (found == null || isHidden) {
      return AppScreen(
        title: 'الطلب',
        onBack: () => isAllowed
            ? backToOrders(context)
            : context.canPop()
            ? context.pop()
            : context.go('/'),
        children: const [Notice('هذا الطلب غير متاح في حسابك الحالي.')],
      );
    }
    return AppScreen(
      title: found.value?.recipientName ?? 'الطلب',
      subtitle: 'طلب رقم $number',
      onBack: () => backToOrders(context),
      actions: [
        HeaderAction(
          LucideIcons.copy,
          'انسخ رقم الطلب',
          () => copyOf(context, 'رقم الطلب', number),
        ),
        if (now.can(MemberPower.exportsDownload))
          DownloadAction('my-shipment', filters: {'number': number}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      children: [
        ?staleNotice(found, onRetry: () => ref.invalidate(provider)),
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (order) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              OrderWhere(order),
              if (order.amount.ask case final ask?) AmountAskCard(ask, isFirst: true),
              for (final change in order.changes) ChangeNote(order, change),
              if (order.parcel != null && order.siblings.isNotEmpty) OrderTogether(order),
              if (now.seesAmounts) OrderMoney(order),
              OrderCustomer(order),
              OrderActions(order),
              OrderFacts(order),
            ],
          ),
        ),
      ],
    );
  }
}
