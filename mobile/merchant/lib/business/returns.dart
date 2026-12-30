import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../session/me.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import 'business_list.dart';

enum _View { current, ready, arrived }

final _orders = ordersProvider((view: OwnView.returning, q: '', slice: null));

class _Arrivals extends HandoverPages {
  @override
  Future<Paged<OwnHandoverRow>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/handovers', {
      'kind': HandoverKind.returnValue.code,
      'cursor': ?cursor,
    }),
    OwnHandoverRow.fromJson,
  );
}

final _arrivals = AsyncNotifierProvider.autoDispose<_Arrivals, Paged<OwnHandoverRow>>(
  _Arrivals.new,
);

class ReturnsScreen extends ConsumerWidget {
  const ReturnsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsRead) || now.isActivating) {
      return AppScreen(
        title: 'الرواجع',
        onBack: () => backFromBusiness(context),
        children: const [Notice('تحتاج صلاحية قراءة الشحنات لعرض الرواجع.')],
      );
    }
    final canReceive = now.can(MemberPower.shipmentsHandover);
    return _Returns(canReceive, key: ValueKey((now.memberId, canReceive)));
  }
}

class _Returns extends ConsumerStatefulWidget {
  const _Returns(this.canReceive, {super.key});
  final bool canReceive;

  @override
  ConsumerState<_Returns> createState() => _ReturnsState();
}

class _ReturnsState extends ConsumerState<_Returns> {
  _View _view = _View.current;
  static const _batch = 4;
  int _limit = _batch;

  Widget _receipt(OwnHandoverRow receipt, String title) => LineRow(
    title: '$title · ${formatNumber(receipt.count)} شحنة',
    note: [
      ?receipt.storeName,
      ?receipt.courierName,
      formatMoment(receipt.at),
      if (receipt.objectBy case final deadline? when receipt.status == HandoverStatus.done)
        'الاعتراض حتى ${formatMoment(deadline)}',
    ].join('، '),
    onTap: () async {
      await context.push('/handovers/${receipt.id}');
      if (mounted) ref.invalidate(_arrivals);
    },
  );

  Widget _history(Set<int> highlighted) {
    final pages = ref.watch(_arrivals);
    final seen = {...highlighted};
    return PagedRows<OwnHandoverRow>(
      pages.whenData(
        (page) => Paged([
          for (final receipt in page.items)
            if (receipt.kind == HandoverKind.returnValue &&
                receipt.status == HandoverStatus.done &&
                seen.add(receipt.id))
              receipt,
        ], page.nextCursor),
      ),
      isApart: true,
      isSliver: true,
      emptyText: pages.value?.nextCursor != null
          ? 'لا توجد استلامات أخرى في هذه الصفحة. يمكنك متابعة البحث في الدفعات الأقدم.'
          : 'لا توجد استلامات أخرى مسجّلة.',
      onRetry: () => ref.invalidate(_arrivals),
      onMore: () => ref.read(_arrivals.notifier).more(),
      row: (item) => AppCard.rows([_receipt(item, 'تم الاستلام')]),
    );
  }

  Widget _shipments() {
    final pages = ref.watch(_orders);
    final ready = _view == _View.ready;
    return PagedRows<OwnShipmentRow>(
      ready
          ? pages.whenData(
              (page) => Paged([
                for (final item in page.items)
                  if (item.next?.step == OwnStep.collect) item,
              ], page.nextCursor),
            )
          : pages,
      isApart: true,
      isSliver: true,
      emptyText: ready ? 'لا توجد شحنة جاهزة ضمن المحمّل.' : 'لا توجد شحنات راجعة الآن.',
      moreLabel: 'تحميل المزيد',
      onRetry: () => ref.invalidate(_orders),
      onMore: () => ref.read(_orders.notifier).more(),
      row: OrderCard.new,
    );
  }

  @override
  Widget build(BuildContext context) {
    final work = widget.canReceive ? ref.watch(handoverWorkProvider) : null;
    final ids = <int>{};
    final tasks = [
      for (final item in [...?work?.value?.confirms, ...?work?.value?.toCheck])
        if (item.kind == HandoverKind.returnValue &&
            (item.status == HandoverStatus.confirming || item.status == HandoverStatus.done) &&
            ids.add(item.id))
          item,
    ];
    return AppScreen(
      title: 'الرواجع',
      onBack: () => backFromBusiness(context),
      onRefresh: () {
        ref.invalidate(countsProvider);
        if (widget.canReceive) ref.invalidate(handoverWorkProvider);
        if (_view == _View.arrived) {
          return ref.refresh(_arrivals.future);
        } else {
          return ref.refresh(_orders.future);
        }
      },
      sliver: _view == _View.arrived ? _history(ids) : _shipments(),
      children: [
        Loaded(
          ref.watch(countsProvider),
          onRetry: () => ref.invalidate(countsProvider),
          builder: (counts) => AppCard(
            children: [
              Wrap(
                spacing: 12,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  Text(
                    formatNumber(counts.returning),
                    style: Texts.figure.copyWith(fontSize: 34, color: context.palette.back),
                  ),
                  const Text('شحنات راجعة إليك الآن', style: Texts.strong),
                ],
              ),
            ],
          ),
        ),
        if (work != null) ...[
          Loaded(
            work,
            onRetry: () => ref.invalidate(handoverWorkProvider),
            builder: (_) => tasks.isEmpty
                ? const SizedBox.shrink()
                : AppCard.rows([
                    for (final item in tasks.take(_limit))
                      _receipt(
                        item,
                        item.status == HandoverStatus.confirming
                            ? 'أكّد استلام الراجع'
                            : 'راجع ما استلمت',
                      ),
                    if (tasks.length > _limit)
                      LineRow(
                        title: 'عرض دفعات أخرى',
                        note: 'المتبقي ${formatNumber(tasks.length - _limit)}',
                        onTap: () => setState(() => _limit += _batch),
                      ),
                    if (_limit > _batch && tasks.length > _batch)
                      LineRow(
                        title: 'اختصار الدفعات',
                        onTap: () => setState(() => _limit = _batch),
                      ),
                  ]),
          ),
          ChoiceChips<_View>(
            wraps: true,
            options: const [
              (_View.current, 'كل الراجع'),
              (_View.ready, 'جاهز للاستلام'),
              (_View.arrived, 'سجل الواصل'),
            ],
            chosen: _view,
            onChoose: (view) => setState(() => _view = view),
          ),
          if (_view == _View.ready)
            const Notice('الجاهز من الشحنات المحمّلة فقط. حمّل المزيد لفحص بقية الرواجع.'),
        ],
      ],
    );
  }
}
