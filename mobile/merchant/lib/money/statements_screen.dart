import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'money_data.dart';
import 'statement_row.dart';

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
    if (payout.ownerBy != null) return this == paused;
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
class StatementsScreen extends ConsumerStatefulWidget {
  const StatementsScreen({super.key});

  @override
  ConsumerState<StatementsScreen> createState() => _StatementsScreenState();
}

class _StatementsScreenState extends ConsumerState<StatementsScreen> {
  String _search = '';
  _View _view = _View.all;

  @override
  Widget build(BuildContext context) {
    final pages = ref.watch(statementsProvider);
    final loaded = pages.value?.items.length ?? 0;
    final mayDownload = ref.watch(nowProvider).can(MemberPower.exportsDownload);
    final term = _searchKey(_search);
    final filtered = term.isNotEmpty || _view != _View.all;
    final results = pages.whenData(
      (page) => Paged<OwnPayout>([
        for (final item in page.items)
          if (_view.includes(item) &&
              (term.isEmpty ||
                  item.id.toString().contains(term) ||
                  _searchKey(item.askedByName ?? '').contains(term) ||
                  _searchKey(item.receiverName ?? '').contains(term)))
            item,
      ], page.nextCursor),
    );
    return AppScreen(
      title: 'كل الكشوف',
      onBack: () => context.go('/money'),
      actions: [if (mayDownload) const DownloadAction('my-payouts')],
      below: SearchBox(
        hint: 'رقم الكشف أو اسم طالبه أو مستلمه',
        query: _search,
        onSearch: (value) => setState(() => _search = value),
      ),
      onRefresh: () => ref.refresh(statementsProvider.future),
      children: [
        ChoiceChips(
          options: [for (final view in _View.values) (view, view.label)],
          chosen: _view,
          onChoose: (view) => setState(() => _view = view),
        ),
        if (results.value case final page? when loaded > 0)
          _Summary(
            page,
            loaded: loaded,
            explainDownload: mayDownload && filtered,
          ),
        PagedRows(
          results,
          emptyText: filtered
              ? 'لا كشف مطابق في الكشوف المحمّلة'
              : 'لا كشف بعد',
          onRetry: () => ref.invalidate(statementsProvider),
          onMore: () => ref.read(statementsProvider.notifier).more(),
          row: StatementRow.new,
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
  });
  final Paged<OwnPayout> page;
  final int loaded;
  final bool explainDownload;

  @override
  Widget build(BuildContext context) {
    final paid = page.items.where(_View.paid.includes);
    final total = paid.fold<int>(0, (sum, item) => sum + item.amount);
    return AppCard(
      spacing: 6,
      children: [
        Text('النتائج ${page.items.length} من $loaded', style: Texts.strong),
        if (paid.isNotEmpty)
          AmountLine('المدفوع في النتائج (د.ع)', total, isMain: true),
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
