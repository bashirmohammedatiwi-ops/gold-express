import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../printing/print_screen.dart';
import '../session/me.dart';
import 'copied_phone.dart';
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
        title: 'تجهيز الطلبات',
        onBack: () => context.go('/'),
        children: const [Notice('افتح قائمة من طلباتك أولاً.')],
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
  /// لها شاشتها: المقاس، ثم هل خرجت
  print('', '', ''),
  printed('طبعتها من قبل', 'نعم، طُبعت كلها', 'نسجلها مطبوعة، فلا نذكّرك بها.'),
  hold('أبقها عندي', 'نعم، أبقها عندي', 'لا يأخذها المندوب حتى تعيدها له.'),
  release(
    'أعدها للمندوب',
    'نعم، أعدها للمندوب',
    'يأخذها المندوب مع غيرها. هذا لا يطلب مندوباً جديداً.',
  );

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
  final _search = TextEditingController();
  bool _searching = false;
  bool _onlySelected = false;
  bool _remaining = false;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  void _toggleSearch() => setState(() {
    _searching = !_searching;
    _search.clear();
    _onlySelected = false;
    _remaining = false;
  });

  void _toggleReview() {
    FocusScope.of(context).unfocus();
    setState(() {
      _onlySelected = !_onlySelected && !_remaining;
      _remaining = false;
      _searching = false;
      _search.clear();
    });
  }

  // لا نؤخر تصفية العرض كي يشمل التحديد فوراً نتيجة آخر حرف كتبه التاجر.
  List<OwnShipmentRow> _matching(List<OwnShipmentRow> rows) {
    final text = localDigits(_search.text).toLowerCase();
    if (text.isEmpty) return rows;
    final phone = copiedPhone(text, searching: true) ?? text.replaceAll(RegExp(r'[ ()]'), '');
    return [
      for (final row in rows)
        if (row.number.contains(text) ||
            localDigits(row.reference ?? '').toLowerCase().contains(text) ||
            (row.oldNumber?.toLowerCase().contains(text) ?? false) ||
            (row.recipientName?.toLowerCase().contains(text) ?? false) ||
            (phone.isNotEmpty && row.recipientPhone.contains(phone)))
          row,
    ];
  }

  void _toggleVisible(List<OwnShipmentRow> shown, {required bool clear}) {
    if (isBusy || shown.isEmpty) return;
    setState(() {
      failure = null;
      for (final row in shown) {
        if (clear) {
          _selected.remove(row.number);
        } else if (_selected.length < _limit) {
          _selected.add(row.number);
        }
      }
      if (_selected.isEmpty) _onlySelected = false;
      if (_selected.length == ref.read(_pages).value?.items.length) _remaining = false;
    });
  }

  late final _pages = orderPages((view: OwnView.running, q: '', slice: widget.slice), widget.scope);

  void _back() => context.canPop() ? context.pop() : context.go('/orders');

  void _toggle(String number) {
    if (isBusy) return;
    if (!_selected.contains(number) && _selected.length == _limit) {
      showToast(context, 'تختار حتى $_limit طلب معاً');
      return;
    }
    setState(() {
      failure = null;
      if (!_selected.remove(number)) _selected.add(number);
      if (_selected.isEmpty) _onlySelected = false;
      if (_selected.length == ref.read(_pages).value?.items.length) _remaining = false;
    });
  }

  Future<void> _review(List<OwnShipmentRow> rows) async {
    final numbers = [for (final row in rows) row.number];
    final action = await showSheet<_Action>(
      context,
      title: 'ما اخترته (${numbers.length})',
      child: Builder(
        builder: (sheet) {
          final mixed = rows.any((row) => row.isHeldBack) && rows.any((row) => !row.isHeldBack);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 12,
            children: [
              Text(
                'بلا ملصق: ${rows.where((r) => !r.isPrinted).length} · مطبوع: ${rows.where((r) => r.isPrinted).length}',
                style: Texts.small,
              ),
              AppButton(
                'اطبع ملصقاتها',
                icon: LucideIcons.printer,
                kind: ButtonKind.gold,
                onPressed: () => Navigator.pop(sheet, _Action.print),
              ),
              if (rows.any((row) => !row.isPrinted))
                AppButton(
                  _Action.printed.label,
                  icon: LucideIcons.check,
                  onPressed: () => Navigator.pop(sheet, _Action.printed),
                ),
              if (mixed)
                const Text(
                  'اختر ما أبقيته عندك وحده، أو ما يأخذه المندوب وحده.',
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
    if (action == _Action.print) {
      final isPrinted = await openPrint(context, numbers);
      if (isPrinted && mounted) _back();
      return;
    }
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
        _Action.print || _Action.printed => 'سجّلنا أن الملصقات طُبعت',
        _Action.hold => 'أبقيتها عندك، فلا يأخذها المندوب',
        _Action.release => 'رجعت إلى طلبات المندوب',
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
      showToast(context, 'تغيّرت القائمة. راجع ما اخترته أولاً.');
      return false;
    }
    return true;
  }

  @override
  Widget build(BuildContext context) {
    final pages = ref.watch(_pages);
    final rows = pages.value?.items ?? const <OwnShipmentRow>[];
    final selected = rows.where((row) => _selected.contains(row.number)).toList();
    final rest = rows.length - selected.length;
    final reviewingRest = _remaining && rest > 0 && selected.isNotEmpty;
    final shown = _onlySelected
        ? selected
        : reviewingRest
        ? rows.where((row) => !_selected.contains(row.number)).toList()
        : _matching(rows);
    final visibleSelected = shown.where((row) => _selected.contains(row.number)).length;
    final hidden = selected.length - visibleSelected;
    final available = _limit - selected.length;
    final clear = visibleSelected == shown.length;
    final narrowed = _search.text.trim().isNotEmpty;
    final more = pages.value?.nextCursor != null;
    ref.listen(_pages, (_, next) {
      if (!next.hasValue || next.isLoading || next.hasError) return;
      _selected.retainAll(next.requireValue.items.map((row) => row.number));
      if (_selected.isEmpty) _onlySelected = false;
      if (_selected.isEmpty || _selected.length == next.requireValue.items.length) {
        _remaining = false;
      }
    });
    final enabled = !pages.isLoading && !pages.hasError && !isBusy;
    return AppScreen(
      title: widget.slice.label,
      onBack: _back,
      actions: [
        HeaderAction(
          _searching ? LucideIcons.x : LucideIcons.search,
          _searching ? 'إغلاق البحث' : 'ابحث فيما عرضناه',
          isBusy ? null : _toggleSearch,
        ),
      ],
      below: _searching
          ? TextField(
              controller: _search,
              autofocus: true,
              textInputAction: TextInputAction.search,
              onChanged: (_) => setState(() {}),
              style: Texts.body.copyWith(color: context.palette.ink),
              decoration: InputDecoration(
                filled: true,
                fillColor: context.palette.panel,
                hintText: 'الاسم أو الهاتف أو رقم الوصل',
                hintStyle: Texts.small.copyWith(color: context.palette.muted),
                border: const OutlineInputBorder(borderRadius: Shape.control),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'امسح البحث',
                        onPressed: () => setState(_search.clear),
                        icon: Icon(LucideIcons.x, color: context.palette.muted),
                      ),
              ),
            )
          : null,
      footerWhileTyping: const [],
      onRefresh: () => ref.refresh(_pages.future),
      footer: [
        if (failure case final problem?) Notice(problem.message, tone: Tone.bad),
        if (hidden > 0 && _searching)
          Text('يشمل التحديد $hidden خارج نتائج البحث', style: Texts.small),
        AppButton(
          'ماذا تعمل بها؟ (${selected.length})',
          icon: LucideIcons.packageCheck,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: !enabled || selected.isEmpty ? null : () => _review(selected),
        ),
      ],
      sliver: PagedRows(
        pages.whenData((page) => Paged(shown, _onlySelected ? null : page.nextCursor)),
        isSliver: true,
        isApart: true,
        moreLabel: 'عرض المزيد',
        emptyText: narrowed
            ? more
                  ? 'ليس فيما عرضناه. اعرض المزيد ليشمله البحث.'
                  : 'لا طلب بهذا البحث'
            : 'لا طلبات في هذه القائمة الآن',
        onRetry: () => ref.invalidate(_pages),
        onMore: () => ref.read(_pages.notifier).more(),
        row: (row) {
          final checked = _selected.contains(row.number);
          final p = context.palette;
          return Semantics(
            checked: checked,
            child: Material(
              color: checked ? p.tint : p.panel,
              shape: RoundedRectangleBorder(
                borderRadius: Shape.control,
                side: BorderSide(color: checked ? p.link : p.line),
              ),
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
                                if (row.isHeldBack) 'أبقيته عندك',
                                row.isPrinted ? 'مطبوع' : 'بلا ملصق',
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
        if (rows.isNotEmpty) ...[
          if (!_searching)
            _SelectionMeter(
              selected: selected.length,
              total: rows.length,
              store: widget.scope.storeId == null ? null : rows.first.storeName,
              remainingOnly: reviewingRest,
              onRemaining:
                  enabled && !_onlySelected && !reviewingRest && rest > 0 && selected.isNotEmpty
                  ? () => setState(() => _remaining = true)
                  : null,
            ),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (_searching)
                Text('النتائج ${shown.length} من ${rows.length} محمّلة', style: Texts.body),
              if (shown.isNotEmpty && !_onlySelected)
                AppButton(
                  clear
                      ? hidden > 0
                            ? 'ألغِ تحديد المعروض'
                            : 'ألغِ التحديد'
                      : available == 0
                      ? 'اكتمل حدّ $_limit'
                      : shown.length - visibleSelected > available
                      ? 'حدّد أول $available'
                      : 'حدّد المعروض',
                  kind: ButtonKind.plain,
                  isSmall: true,
                  onPressed: !enabled || (!clear && available == 0)
                      ? null
                      : () => _toggleVisible(shown, clear: clear),
                ),
              if (selected.isNotEmpty)
                AppButton(
                  _onlySelected || reviewingRest ? 'عرض الكل' : 'المحدد فقط',
                  kind: _onlySelected || reviewingRest ? ButtonKind.brand : ButtonKind.plain,
                  isSmall: true,
                  onPressed: enabled ? _toggleReview : null,
                ),
            ],
          ),
          if (_searching && selected.isNotEmpty)
            Text('المحدد ${selected.length} · خارج النتائج $hidden', style: Texts.small),
        ],
      ],
    );
  }
}

class _SelectionMeter extends StatelessWidget {
  const _SelectionMeter({
    required this.selected,
    required this.total,
    required this.store,
    required this.remainingOnly,
    required this.onRemaining,
  });
  final int selected;
  final int total;
  final String? store;
  final bool remainingOnly;
  final VoidCallback? onRemaining;

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final left = formatNumber(total - selected);
    return DecoratedBox(
      decoration: BoxDecoration(color: p.hero, borderRadius: Shape.control),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 8,
          children: [
            if (store != null)
              Text(store!, style: Texts.small.copyWith(color: Palette.onHeroMuted)),
            Text(
              'المحدد ${formatNumber(selected)} من ${formatNumber(total)} محمّلة',
              style: Texts.strong.copyWith(color: Palette.onHero),
            ),
            LinearProgressIndicator(
              value: selected / total,
              minHeight: 6,
              borderRadius: Shape.pill,
              color: Palette.gold,
              backgroundColor: Palette.onHero.withValues(alpha: 0.20),
              semanticsLabel: 'ما اخترته مما عرضناه',
            ),
            if (onRemaining != null)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: TextButton(
                  style: TextButton.styleFrom(
                    foregroundColor: Palette.gold,
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                  ),
                  onPressed: onRemaining,
                  child: Text(
                    'عرض المتبقي ($left)',
                    style: Texts.strong.copyWith(color: Palette.gold),
                  ),
                ),
              )
            else if (remainingOnly)
              Text(
                'تعرض غير المحدد فقط · $left',
                style: Texts.small.copyWith(color: Palette.onHero),
              ),
          ],
        ),
      ),
    );
  }
}
