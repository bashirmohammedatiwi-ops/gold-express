import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/copied_phone.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import 'compensation_row.dart';
import 'help_data.dart';
import 'open_sent.dart';
import 'ticket_row.dart';

class TicketsScreen extends ConsumerWidget {
  const TicketsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.usesHelp || now.isActivating) return _notAllowed(context);
    return _Tickets(key: ValueKey(now.memberId));
  }
}

Widget _notAllowed(BuildContext context) => AppScreen(
  title: 'المساعدة',
  onBack: () => backToHelp(context),
  children: const [Notice('لا يمكنك عرض هذه القائمة في حسابك الحالي.')],
);

class _Tickets extends ConsumerStatefulWidget {
  const _Tickets({super.key});

  @override
  ConsumerState<_Tickets> createState() => _TicketsState();
}

class _TicketsState extends ConsumerState<_Tickets> {
  TicketStatus? _status;
  String? _topic;
  String _search = '';

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(nowProvider);
    final all = ref.watch(ticketsProvider);
    if (all.error case ApiFailure(status: 401 || 403)) return _notAllowed(context);
    final items = all.value?.items ?? const <OwnTicketRow>[];
    final more = all.value?.nextCursor != null;
    final topics = {for (final ticket in items) ticket.title, ?_topic};
    final filtered = _status != null || _topic != null || _search.isNotEmpty;
    final shown = !filtered
        ? all
        : all.whenData(
            (page) => Paged([
              for (final row in page.items)
                if ((_status == null || row.status == _status) &&
                    (_topic == null || row.title == _topic) &&
                    (_search.isEmpty ||
                        [
                          row.title,
                          row.id.toString(),
                          ?row.number,
                          ?row.recipientName,
                        ].any((part) => localDigits(part).toLowerCase().contains(_search))))
                  row,
            ], page.nextCursor),
          );
    return AppScreen(
      title: 'كل طلباتك',
      onBack: () => backToHelp(context),
      actions: [
        if (filtered)
          HeaderAction(
            LucideIcons.x,
            'إلغاء التصفية',
            () => setState(() {
              _status = null;
              _topic = null;
              _search = '';
            }),
          )
        else if (now.can(MemberPower.exportsDownload))
          const DownloadAction('my-tickets'),
      ],
      onRefresh: () => ref.refresh(ticketsProvider.future),
      below: SearchBox(
        hint: 'طلب أو شحنة أو اسم الزبون',
        query: _search,
        onSearch: (text) => setState(() => _search = localDigits(text).toLowerCase()),
      ),
      sliver: PagedRows(
        shown,
        isSliver: true,
        isApart: true,
        emptyText: !filtered
            ? 'لا طلبات بعد'
            : more
            ? 'لم يطابق طلب من المحمّل. اعرض الأقدم لمتابعة البحث.'
            : 'لا طلبات تطابق التصفية',
        onRetry: () => ref.invalidate(ticketsProvider),
        onMore: () => ref.read(ticketsProvider.notifier).more(),
        row: (row) => AppCard.rows([TicketRow(row)]),
      ),
      children: [
        if (now.can(MemberPower.shipmentsRead) && now.mayReport(OwnProblem.late))
          AppButton(
            'تذكرة جديدة لشحنة',
            icon: LucideIcons.package,
            kind: ButtonKind.plain,
            onPressed: () => context.push('/help/shipments'),
          ),
        ChoiceChips<TicketStatus?>(
          options: [
            (null, 'كل الحالات'),
            for (final status in [
              TicketStatus.waiting,
              TicketStatus.solved,
              TicketStatus.open,
              TicketStatus.inCase,
              TicketStatus.closed,
            ])
              (status, status.label),
          ],
          chosen: _status,
          onChoose: (status) => setState(() => _status = status),
        ),
        if (topics.isNotEmpty)
          ChoiceChips<String?>(
            options: [(null, 'كل المواضيع'), for (final topic in topics) (topic, topic)],
            chosen: _topic,
            onChoose: (topic) => setState(() => _topic = topic),
          ),
        if (all.hasValue)
          Semantics(
            liveRegion: true,
            child: Text(
              'المعروض: ${formatNumber(shown.value?.items.length ?? 0)} من ${formatNumber(items.length)}'
              '${more ? ' · البحث والتصفية في الطلبات المحمّلة فقط' : ''}',
              style: Texts.small.copyWith(color: context.palette.muted),
            ),
          ),
      ],
    );
  }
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
class WhichShipmentScreen extends ConsumerWidget {
  const WhichShipmentScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsRead) ||
        !now.mayReport(OwnProblem.late) ||
        now.isActivating) {
      return _notAllowed(context);
    }
    return _Chooser(key: ValueKey(now.memberId));
  }
}

class _Chooser extends ConsumerStatefulWidget {
  const _Chooser({super.key});

  @override
  ConsumerState<_Chooser> createState() => _WhichShipmentScreenState();
}

class _WhichShipmentScreenState extends ConsumerState<_Chooser> {
  String _q = '';
  OwnView _view = OwnView.running;

  @override
  Widget build(BuildContext context) {
    final orders = ordersProvider((view: _view, q: _q, slice: null));
    return AppScreen(
      title: 'أي شحنة؟',
      onBack: () => backToHelp(context),
      below: SearchBox(
        hint: 'اسم الزبون أو هاتفه',
        query: _q,
        onSearch: (q) => setState(() => _q = copiedPhone(q, searching: true) ?? localDigits(q)),
      ),
      sliver: PagedRows(
        ref.watch(orders),
        key: ValueKey((_view, _q)),
        isSliver: true,
        isApart: true,
        emptyText: _q.isEmpty ? 'لا شحنات هنا الآن' : 'لا شحنة بهذا الاسم أو الرقم',
        onRetry: () => ref.invalidate(orders),
        onMore: () => ref.read(orders.notifier).more(),
        row: (one) => AppCard.rows([
          OrderRow(one, onTap: () => context.pushReplacement('/orders/${one.number}/problem')),
        ]),
      ),
      children: [
        // البحث في كل شحناته، أياً كان قسمها
        if (_q.isEmpty)
          ChoiceChips(
            options: [
              for (final view in const [
                OwnView.running,
                OwnView.delivered,
                OwnView.returning,
                OwnView.ended,
                OwnView.needs,
              ])
                (view, view.label),
            ],
            chosen: _view,
            onChoose: (view) => setState(() => _view = view),
          ),
        if (_q.isNotEmpty)
          const Text('البحث في كل الحالات بالاسم أو الهاتف أو رقم الشحنة أو الوصل.'),
      ],
    );
  }
}
