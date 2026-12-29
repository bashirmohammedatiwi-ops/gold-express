import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import 'compensation_row.dart';
import 'help_data.dart';
import 'open_sent.dart';
import 'ticket_row.dart';

class TicketsScreen extends ConsumerWidget {
  const TicketsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'كل طلباتك',
    onBack: () => backToHelp(context),
    actions: [
      if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
        const DownloadAction('my-tickets'),
    ],
    onRefresh: () => ref.refresh(ticketsProvider.future),
    children: [
      PagedRows(
        ref.watch(ticketsProvider),
        emptyText: 'لا طلبات بعد',
        onRetry: () => ref.invalidate(ticketsProvider),
        onMore: () => ref.read(ticketsProvider.notifier).more(),
        row: TicketRow.new,
      ),
    ],
  );
}

class CompensationsScreen extends ConsumerWidget {
  const CompensationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'التعويضات',
    onBack: () => backToHelp(context),
    actions: [
      if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
        const DownloadAction('my-compensations'),
    ],
    onRefresh: () => ref.refresh(compensationsProvider.future),
    children: [
      PagedRows(
        ref.watch(compensationsProvider),
        emptyText: 'لا تعويضات بعد',
        onRetry: () => ref.invalidate(compensationsProvider),
        onMore: () => ref.read(compensationsProvider.notifier).more(),
        row: CompensationRow.new,
      ),
    ],
  );
}

/// «أي شحنة؟» قبل البلاغ، لمن بدأ من المساعدة لا من الشحنة نفسها
class WhichShipmentScreen extends ConsumerStatefulWidget {
  const WhichShipmentScreen({super.key});

  @override
  ConsumerState<WhichShipmentScreen> createState() => _WhichShipmentScreenState();
}

class _WhichShipmentScreenState extends ConsumerState<WhichShipmentScreen> {
  String _q = '';
  OwnView _view = OwnView.running;

  @override
  Widget build(BuildContext context) {
    final orders = ordersProvider((view: _view, q: _q, today: false));
    return AppScreen(
      title: 'أي شحنة؟',
      onBack: () => backToHelp(context),
      below: SearchBox(
        hint: 'اسم الزبون أو هاتفه',
        query: _q,
        onSearch: (q) => setState(() => _q = q),
      ),
      children: [
        // البحث في كل شحناته، أياً كان قسمها
        if (_q.isEmpty)
          ChoiceChips(
            options: [
              for (final view in const [OwnView.running, OwnView.delivered, OwnView.returning])
                (view, view.label),
            ],
            chosen: _view,
            onChoose: (view) => setState(() => _view = view),
          ),
        PagedRows(
          ref.watch(orders),
          emptyText: _q.isEmpty ? 'لا شحنات هنا الآن' : 'لا شحنة بهذا الاسم أو الرقم',
          onRetry: () => ref.invalidate(orders),
          onMore: () => ref.read(orders.notifier).more(),
          row: (one) =>
              OrderRow(one, onTap: () => context.pushReplacement('/orders/${one.number}/problem')),
        ),
      ],
    );
  }
}
