import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../handovers/print_labels.dart';
import '../session/me.dart';
import 'order_row.dart';
import 'shipment_data.dart';

/// صلاحيات طباعة التاجر نفسها على الخادم. لا يتغير شيء بمجرد قراءة القائمة.
bool mayPrepare(MemberNow now, OrderSlice? slice) =>
    !now.isActivating &&
    now.can(MemberPower.shipmentsRead) &&
    (now.can(MemberPower.shipmentsHandover) || now.can(MemberPower.shipmentsCreate)) &&
    slice?.place == OwnPlace.yours;

class PrepareScreen extends ConsumerWidget {
  const PrepareScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final (:view, :slice) = ref.watch(ordersViewProvider);
    final scope = ref.watch(orderSelectionProvider);
    if (slice == null || !mayPrepare(now, slice) || view != OwnView.running) {
      return AppScreen(
        title: 'تجهيز الشحنات',
        onBack: () => context.go('/'),
        children: const [Notice('افتح قائمة متاحة لك من شحناتك أولاً.')],
      );
    }
    return _Prepare(
      key: ValueKey((now.memberId, slice, scope)),
      member: now.memberId,
      slice: slice,
      scope: scope,
    );
  }
}

enum _Action {
  printed('تأكيد الطباعة', 'أؤكد خروج الملصقات', 'تُرفع الشحنات التي طُبعت من قائمة جاهز للطباعة.'),
  hold('أجّل النقل', 'نعم، أجّل النقل', 'تبقى عندك خارج عدّ المندوب حتى تعيدها للنقل.'),
  release('أعد للنقل', 'نعم، أعد للنقل', 'تعود لعدّ المندوب. لا يطلب هذا الإجراء مندوباً جديداً.');

  const _Action(this.label, this.confirm, this.note);
  final String label;
  final String confirm;
  final String note;
}

class _Prepare extends ConsumerStatefulWidget {
  const _Prepare({super.key, required this.member, required this.slice, required this.scope});
  final int member;
  final OrderSlice slice;
  final OrderScope scope;

  @override
  ConsumerState<_Prepare> createState() => _PrepareState();
}

class _PrepareState extends ConsumerState<_Prepare> with Submitting {
  // حدّ الملصقات بالأرقام في رابط PDF، لا حدّ الطباعة بالمتجر.
  static const _limit = 100;
  final _selected = <String>{};
  late final _pages = orderPages((view: OwnView.running, q: '', slice: widget.slice), widget.scope);

  void _back() => context.canPop() ? context.pop() : context.go('/orders');

  void _toggle(String number) {
    if (isBusy) return;
    if (!_selected.contains(number) && _selected.length == _limit) {
      showToast(context, 'اختر حتى $_limit شحنة في الدفعة الواحدة');
      return;
    }
    setState(() {
      failure = null;
      if (!_selected.remove(number)) _selected.add(number);
    });
  }

  Future<void> _review(List<OwnShipmentRow> rows) async {
    final numbers = [for (final row in rows) row.number];
    final action = await showSheet<_Action>(
      context,
      title: 'الشحنات المحددة (${numbers.length})',
      child: Builder(
        builder: (sheet) {
          final mixed = rows.any((row) => row.isHeldBack) && rows.any((row) => !row.isHeldBack);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              PrintLabels({
                'numbers': numbers.join(','),
              }, canPrint: () => mounted && _stillSelected(rows)),
              if (rows.any((row) => !row.isPrinted))
                AppButton(
                  _Action.printed.label,
                  icon: LucideIcons.check,
                  onPressed: () => Navigator.pop(sheet, _Action.printed),
                ),
              if (mixed)
                const Text(
                  'لتغيير موعد النقل، اختر الشحنات المؤجلة وحدها أو الجاهزة وحدها.',
                  style: Texts.small,
                )
              else
                AppButton(
                  rows.first.isHeldBack ? _Action.release.label : _Action.hold.label,
                  kind: ButtonKind.plain,
                  icon: LucideIcons.truck,
                  onPressed: () =>
                      Navigator.pop(sheet, rows.first.isHeldBack ? _Action.release : _Action.hold),
                ),
            ],
          );
        },
      ),
    );
    if (!mounted || action == null || !_stillSelected(rows)) return;
    final ok = await showSheet<bool>(
      context,
      title: '${action.label} (${numbers.length})',
      child: Builder(
        builder: (sheet) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            Text(action.note, style: Texts.body),
            Text(numbers.join('، '), style: Texts.small),
            AppButton(action.confirm, onPressed: () => Navigator.pop(sheet, true)),
            AppButton(
              'رجوع للاختيار',
              kind: ButtonKind.quiet,
              onPressed: () => Navigator.pop(sheet, false),
            ),
          ],
        ),
      ),
    );
    if (!mounted || ok != true || !_stillSelected(rows)) return;
    final done = await submit(
      () => ref.read(apiProvider).post(
        action == _Action.printed ? '/merchant-app/labels/printed' : '/merchant-app/hold-back',
        {'numbers': numbers, if (action != _Action.printed) 'isHeldBack': action == _Action.hold},
      ),
    );
    if (!mounted || ref.read(workplaceProvider) != widget.member) return;
    if (done) {
      refreshHandovers(ref);
      _back();
      showToast(context, switch (action) {
        _Action.printed => 'سُجّل تأكيد الطباعة',
        _Action.hold => 'تأجّل نقل الشحنات المحددة',
        _Action.release => 'عادت الشحنات المحددة للنقل',
      });
    }
  }

  /// تتجدد القائمة حتى واللوحة مفتوحة. لا نعتمد تغيّر الاختيار خلف المستخدم.
  bool _stillSelected(List<OwnShipmentRow> rows) {
    if (ref.read(workplaceProvider) != widget.member ||
        !mayPrepare(ref.read(nowProvider), widget.slice)) {
      return false;
    }
    final page = ref.read(_pages);
    final current = {
      for (final row in page.value?.items ?? const <OwnShipmentRow>[]) row.number: row,
    };
    if (page.hasError ||
        page.isLoading ||
        rows.any(
          (r) =>
              !_selected.contains(r.number) ||
              current[r.number]?.isHeldBack != r.isHeldBack ||
              current[r.number]?.isPrinted != r.isPrinted,
        )) {
      showToast(context, 'تغيّرت القائمة. راجع الشحنات المحددة أولاً.');
      return false;
    }
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final pages = ref.watch(_pages);
    final rows = pages.value?.items ?? const <OwnShipmentRow>[];
    final selected = rows.where((row) => _selected.contains(row.number)).toList();
    ref.listen(_pages, (_, next) {
      if (!next.hasValue || next.isLoading || next.hasError) return;
      _selected.retainAll(next.requireValue.items.map((row) => row.number));
    });
    final enabled = !pages.isLoading && !pages.hasError && !isBusy;
    return AppScreen(
      title: widget.slice.label,
      onBack: _back,
      onRefresh: () => ref.refresh(_pages.future),
      footer: [
        if (failure case final problem?) Notice(problem.message, tone: Tone.bad),
        AppButton(
          'تجهيز المحدد (${selected.length})',
          icon: LucideIcons.packageCheck,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: !enabled || selected.isEmpty ? null : () => _review(selected),
        ),
      ],
      sliver: PagedRows(
        pages,
        isSliver: true,
        isApart: true,
        moreLabel: 'عرض المزيد',
        emptyText: 'لا توجد شحنات في هذه القائمة الآن',
        onRetry: () => ref.invalidate(_pages),
        onMore: () => ref.read(_pages.notifier).more(),
        row: (row) {
          final checked = _selected.contains(row.number);
          final p = context.palette;
          return Semantics(
            checked: checked,
            child: Material(
              color: checked ? p.tint : p.wash,
              borderRadius: Shape.control,
              child: InkWell(
                borderRadius: Shape.control,
                onTap: enabled ? () => _toggle(row.number) : null,
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    spacing: 12,
                    children: [
                      Icon(
                        checked ? LucideIcons.circleCheck : LucideIcons.circle,
                        color: checked ? p.link : p.muted,
                      ),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          spacing: 4,
                          children: [
                            Text(
                              row.recipientName ?? formatPhone(row.recipientPhone),
                              style: Texts.strong,
                            ),
                            Text(
                              [row.number, ?row.reference, ?row.storeName].join(' · '),
                              style: Texts.small,
                            ),
                            Text(
                              [
                                placeText(row.governorate, row.areaName),
                                if (row.isHeldBack) 'مؤجلة',
                                row.isPrinted ? 'مطبوع' : 'بانتظار الطباعة',
                              ].join(' · '),
                              style: Texts.small.copyWith(color: p.muted),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          );
        },
      ),
      children: [
        if (rows.isNotEmpty)
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text('المعروض ${formatNumber(rows.length)}', style: Texts.body),
              AppButton(
                selected.isNotEmpty
                    ? 'ألغِ التحديد'
                    : rows.length > _limit
                    ? 'حدّد أول $_limit'
                    : 'حدّد المعروض',
                kind: ButtonKind.plain,
                isSmall: true,
                onPressed: !enabled
                    ? null
                    : () => setState(() {
                        failure = null;
                        if (selected.isEmpty) {
                          _selected.addAll(rows.take(_limit).map((row) => row.number));
                        } else {
                          _selected.clear();
                        }
                      }),
              ),
            ],
          ),
      ],
    );
  }
}
