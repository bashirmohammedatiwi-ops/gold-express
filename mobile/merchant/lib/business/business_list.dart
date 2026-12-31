import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/order_row.dart';

void backFromBusiness(BuildContext context) => context.canPop() ? context.pop() : context.go('/');

/// فتح قائمة مستقلة من التقرير أو سجل الزبون لا يبدّل تصفية «شحناتي».
class BusinessList {
  BusinessList({
    required this.memberId,
    required this.title,
    required Map<String, Object> filters,
    this.note,
  }) : filters = Map.unmodifiable(filters);
  final int memberId;
  final String title;
  final String? note;
  final Map<String, Object> filters;
}

class _Pages extends PagedNotifier<OwnShipmentRow> {
  _Pages(this.list);
  final BusinessList list;
  @override
  Future<Paged<OwnShipmentRow>> build() {
    ref.watch(workplaceProvider);
    return super.build();
  }

  @override
  Future<Paged<OwnShipmentRow>> read(int? cursor) async {
    if (ref.read(workplaceProvider) != list.memberId) return const Paged([], null);
    final json = await ref.read(apiProvider).get('/merchant-app/shipments', {
      ...list.filters,
      'cursor': ?cursor,
    });
    return Paged.fromJson(json, OwnShipmentRow.fromJson);
  }
}

final _pages = AsyncNotifierProvider.autoDispose
    .family<_Pages, Paged<OwnShipmentRow>, BusinessList>(_Pages.new);

class BusinessListScreen extends ConsumerWidget {
  const BusinessListScreen(this.list, {super.key});
  final BusinessList? list;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final request = list;
    if (request == null ||
        request.memberId != now.memberId ||
        now.isActivating ||
        !now.can(MemberPower.shipmentsRead)) {
      return AppScreen(
        title: 'الطلبات',
        onBack: () => backFromBusiness(context),
        children: const [Notice('أعد فتح القائمة من حسابك الحالي.', tone: Tone.neutral)],
      );
    }
    final provider = _pages(request);
    return AppScreen(
      title: inOrderWords(request.title),
      onBack: () => backFromBusiness(context),
      onRefresh: () => ref.refresh(provider.future),
      actions: [
        if (now.can(MemberPower.exportsDownload))
          DownloadAction('my-shipments', filters: request.filters),
      ],
      sliver: PagedRows(
        ref.watch(provider),
        isSliver: true,
        isApart: true,
        emptyText: 'لا طلبات بهذا الاختيار',
        onRetry: () => ref.invalidate(provider),
        onMore: () => ref.read(provider.notifier).more(),
        row: OrderCard.new,
      ),
      children: [
        if (request.note case final text?)
          Text(text, style: Texts.body.copyWith(color: context.palette.muted)),
      ],
    );
  }
}
