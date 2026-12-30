import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/copied_phone.dart';
import '../shipments/order_copy.dart';
import '../shipments/order_row.dart';
import 'business_list.dart';

typedef _Search = ({int memberId, String query});

Map<String, Object> _filters(String query) => {if (query.isNotEmpty) 'q': query};

final _shortNumber = RegExp(r'^\d{1,3}$');

class _Customers extends PagedNotifier<OwnCustomer> {
  _Customers(this.search);
  final _Search search;

  @override
  Future<Paged<OwnCustomer>> build() {
    ref.watch(workplaceProvider);
    return super.build();
  }

  @override
  Future<Paged<OwnCustomer>> read(int? cursor) async {
    if (ref.read(workplaceProvider) != search.memberId || _shortNumber.hasMatch(search.query)) {
      return const Paged([], null);
    }
    final json = await ref.read(apiProvider).get('/merchant-app/customer-list', {
      ..._filters(search.query),
      'cursor': ?cursor,
    });
    return Paged.fromJson(json, OwnCustomer.fromJson);
  }
}

final _customers = AsyncNotifierProvider.autoDispose
    .family<_Customers, Paged<OwnCustomer>, _Search>(_Customers.new);

class CustomersScreen extends ConsumerWidget {
  const CustomersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsRead) || now.isActivating) {
      return AppScreen(
        title: 'زبائني',
        onBack: () => backFromBusiness(context),
        children: const [Notice('لا يمكنك عرض الزبائن في هذا الحساب.')],
      );
    }
    // تغيير العضوية يمسح النص والمؤقت، حتى إذا لم يكتمل البحث بعد.
    return _Directory(now, key: ValueKey(now.memberId));
  }
}

class _Directory extends ConsumerStatefulWidget {
  const _Directory(this.now, {super.key});
  final MemberNow now;

  @override
  ConsumerState<_Directory> createState() => _DirectoryState();
}

class _DirectoryState extends ConsumerState<_Directory> {
  String _query = '';

  void _search(String value) {
    // الدليل يبحث بالهاتف والاسم فقط. لا نخزّن النص في المسار أو خارج العضوية.
    final text = localDigits(value).trim();
    final compact = text.replaceAll(RegExp(r'[\s()-]'), '');
    final next = copiedPhone(text) ?? (RegExp(r'^\d+$').hasMatch(compact) ? compact : text);
    if (_query != next) setState(() => _query = next);
  }

  @override
  Widget build(BuildContext context) {
    final now = widget.now;
    final provider = _customers((memberId: now.memberId, query: _query));
    final pages = ref.watch(provider);
    final short = _shortNumber.hasMatch(_query);
    final loaded = pages.value;
    return AppScreen(
      title: 'زبائني',
      onBack: () => backFromBusiness(context),
      onRefresh: short ? null : () => ref.refresh(provider.future),
      actions: [
        if (!short && now.can(MemberPower.exportsDownload))
          DownloadAction('my-customers', filters: _filters(_query)),
      ],
      below: SearchBox(hint: 'اسم الزبون أو هاتفه', query: _query, onSearch: _search),
      sliver: PagedRows(
        pages,
        key: ValueKey(_query),
        isApart: true,
        isSliver: true,
        emptyText: short
            ? 'اكتب أربعة أرقام على الأقل من الهاتف.'
            : loaded?.nextCursor != null
            ? 'لا توجد أسماء في هذه الصفحة. اعرض المزيد لمتابعة البحث.'
            : _query.isEmpty
            ? 'سيظهر الزبائن هنا عند إضافة شحناتهم.'
            : 'لا يوجد زبون بهذا الاسم أو الهاتف.',
        moreLabel: 'عرض المزيد من الزبائن',
        onRetry: () => ref.invalidate(provider),
        onMore: () => ref.read(provider.notifier).more(),
        row: (customer) => _CustomerCard(customer, now.memberId),
      ),
      children: [
        if (loaded != null && loaded.items.isNotEmpty && !pages.hasError)
          Semantics(
            liveRegion: true,
            child: Text(
              'الزبائن المعروضون: ${formatNumber(loaded.items.length)} · الأحدث أولاً',
              style: Texts.small.copyWith(color: context.palette.muted),
            ),
          ),
      ],
    );
  }
}

class _CustomerCard extends StatelessWidget {
  const _CustomerCard(this.customer, this.memberId);
  final OwnCustomer customer;
  final int memberId;

  @override
  Widget build(BuildContext context) {
    // الرقم الناقص أو المحجوب لا يصل إلى الحافظة ولا يصبح بحثاً جزئياً عن زبائن آخرين.
    final number = copiedPhone(customer.phone);
    final phone = number == null ? 'الهاتف غير متاح' : formatPhone(number);
    final name = customer.name?.trim();
    final named = name != null && name.isNotEmpty;
    final title = named ? name : phone;
    final muted = Texts.small.copyWith(color: context.palette.muted);
    return AppCard(
      isRaised: true,
      spacing: 12,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 3,
          children: [
            if (named) Semantics(header: true, child: Text(title, style: Texts.title)),
            Row(
              children: [
                Expanded(
                  child: Text(
                    phone,
                    style: named ? Texts.strong : Texts.title,
                    textDirection: number == null ? null : TextDirection.ltr,
                  ),
                ),
                if (number != null) OrderCopy('هاتف الزبون', number),
              ],
            ),
            Text(placeText(customer.governorate, customer.areaName), style: muted),
          ],
        ),
        _Figures(customer),
        LineRow(
          title: 'آخر شحنة ${customer.lastNumber}',
          note: formatMoment(customer.lastAt),
          onTap: () => context.push('/orders/${customer.lastNumber}'),
        ),
        if (number != null)
          AppButton(
            'سجل الشحنات',
            icon: LucideIcons.history,
            kind: ButtonKind.plain,
            onPressed: () => context.push(
              '/business/list',
              extra: BusinessList(
                memberId: memberId,
                title: 'شحنات $title',
                note: 'تشمل الشحنات التي استعملت هذا الرقم هاتفاً رئيسياً أو ثانياً.',
                filters: {'q': number},
              ),
            ),
          ),
      ],
    );
  }
}

class _Figures extends StatelessWidget {
  const _Figures(this.customer);
  final OwnCustomer customer;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.3;
    final cells = [
      for (final (label, number, color) in [
        ('الطلبات', customer.orders, palette.link),
        ('وصلت', customer.arrived, palette.good),
        ('رجعت', customer.returned, palette.back),
      ])
        MergeSemantics(
          child: Flex(
            direction: large ? Axis.horizontal : Axis.vertical,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(label, style: Texts.small.copyWith(color: palette.muted)),
              if (large)
                Flexible(
                  child: Text(formatNumber(number), style: Texts.strong.copyWith(color: color)),
                )
              else
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(formatNumber(number), style: Texts.title.copyWith(color: color)),
                ),
            ],
          ),
        ),
    ];
    return DecoratedBox(
      decoration: BoxDecoration(color: palette.wash, borderRadius: Shape.control),
      child: Padding(
        padding: const EdgeInsets.all(10),
        child: large
            ? Column(spacing: 6, children: cells)
            : Row(children: [for (final cell in cells) Expanded(child: cell)]),
      ),
    );
  }
}
