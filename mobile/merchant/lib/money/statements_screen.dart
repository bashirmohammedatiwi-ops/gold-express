import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'money_data.dart';
import 'statement_row.dart';
import 'wallet_privacy.dart';

/// ما ينتظر صاحب الحساب يظل متوقفاً ولو كان طلب الفرع جارياً.
enum _View {
  all('الكل'),
  paid('مدفوع'),
  active('قيد التنفيذ'),
  paused('متوقف'),
  rejected('مرفوض'),
  cancelled('ملغى');

  const _View(this.label);
  final String label;

  bool includes(OwnPayout payout) {
    if (this == all) return true;
    if (payout.isPaused) return this == paused;
    final group = switch (payout.status) {
      PayoutStatus.paid => paid,
      PayoutStatus.requested ||
      PayoutStatus.reviewed ||
      PayoutStatus.approved ||
      PayoutStatus.out => active,
      PayoutStatus.rejected => rejected,
      PayoutStatus.cancelled => cancelled,
      PayoutStatus.unknown => null,
    };
    return this == group;
  }
}

String _searchKey(String text) => normalizeCode(foldArabic(text));

/// كل دفعة للتاجر، الأحدث أولاً. البحث لا يطلب بيانات أخرى ولا يغيّر مؤشر القراءة.
class StatementsScreen extends ConsumerWidget {
  const StatementsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(walletHiddenProvider)) return HiddenWallet(onBack: () => context.go('/money'));
    return _Statements(key: ValueKey(ref.watch(nowProvider).memberId));
  }
}

class _Statements extends ConsumerStatefulWidget {
  const _Statements({super.key});
  @override
  ConsumerState<_Statements> createState() => _StatementsScreenState();
}

class _StatementsScreenState extends ConsumerState<_Statements> {
  String _search = '';
  _View _view = _View.all;
  int _reset = 0;

  void _clear() {
    FocusScope.of(context).unfocus();
    setState(() {
      _reset++;
      _search = '';
      _view = _View.all;
    });
  }

  @override
  Widget build(BuildContext context) {
    final pages = ref.watch(statementsProvider);
    final loaded = pages.value?.items.length ?? 0;
    final mayDownload = ref.watch(nowProvider).can(MemberPower.exportsDownload);
    final term = _searchKey(_search);
    final amount = int.tryParse(term.replaceAll(RegExp('[,٬]'), ''));
    final filtered = term.isNotEmpty || _view != _View.all;
    final results = pages.whenData(
      (page) => Paged<OwnPayout>([
        for (final item in page.items)
          if (_view.includes(item) &&
              (term.isEmpty ||
                  item.id.toString().contains(term) ||
                  amount == item.amount ||
                  _searchKey(item.askedByName ?? '').contains(term) ||
                  _searchKey(item.receiverName ?? '').contains(term)))
            item,
      ], page.nextCursor),
    );
    return AppScreen(
      title: 'كل الكشوف',
      onBack: () => context.go('/money'),
      actions: [const WalletVisibility(), if (mayDownload) const DownloadAction('my-payouts')],
      below: SearchBox(
        key: ValueKey(_reset),
        hint: 'رقم الكشف أو الاسم أو المبلغ',
        query: _search,
        onSearch: (value) => setState(() => _search = value),
      ),
      onRefresh: () => ref.refresh(statementsProvider.future),
      sliver: PagedRows(
        results,
        isApart: true,
        isSliver: true,
        emptyText: filtered ? 'لا كشف مطابق في الكشوف المحمّلة' : 'لا كشف بعد',
        onRetry: () => ref.invalidate(statementsProvider),
        onMore: () => ref.read(statementsProvider.notifier).more(),
        row: (item) => AppCard.rows([StatementRow(item)]),
      ),
      children: [
        ChoiceChips(
          wraps: true,
          options: [for (final view in _View.values) (view, view.label)],
          chosen: _view,
          onChoose: (view) => setState(() => _view = view),
        ),
        if (results.value case final page? when loaded > 0)
          _Summary(
            page,
            loaded: loaded,
            explainDownload: mayDownload && filtered,
            clear: filtered ? _clear : null,
          ),
      ],
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary(
    this.page, {
    required this.loaded,
    required this.explainDownload,
    required this.clear,
  });
  final Paged<OwnPayout> page;
  final int loaded;
  final bool explainDownload;
  final VoidCallback? clear;

  @override
  Widget build(BuildContext context) {
    final paid = page.items.where(_View.paid.includes);
    final total = paid.fold<int>(0, (sum, item) => sum + item.amount);
    return AppCard(
      spacing: 6,
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: 6,
          children: [
            Text('النتائج ${page.items.length} من $loaded', style: Texts.strong),
            if (clear != null)
              AppButton('مسح التصفية', kind: ButtonKind.quiet, isSmall: true, onPressed: clear),
          ],
        ),
        if (paid.isNotEmpty) AmountLine('المدفوع في النتائج (د.ع)', total, isMain: true),
        if (page.nextCursor != null)
          const Text(
            'الحساب والبحث في الكشوف المحمّلة فقط. اضغط «عرض الأقدم» لتضمين المزيد.',
            style: Texts.small,
          ),
        if (explainDownload)
          Text(
            'التنزيل يشمل كل الكشوف دون تصفية.',
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
      ],
    );
  }
}
