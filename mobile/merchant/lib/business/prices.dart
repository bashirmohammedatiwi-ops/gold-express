import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'business_list.dart';

typedef _Scope = ({int member, int? store});

final _prices = FutureProvider.autoDispose.family<OwnPrices, _Scope>((ref, scope) async {
  if (ref.watch(workplaceProvider) != scope.member) {
    throw StateError('تغيّر الحساب');
  }
  final json = await ref.read(apiProvider).get('/merchant-app/prices', {'storeId': ?scope.store});
  final result = OwnPrices.fromJson(json);
  if (scope.store != null && result.storeId != scope.store) {
    throw StateError('تغيّر المتجر');
  }
  return result;
});

class PricesScreen extends ConsumerWidget {
  const PricesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (now.isActivating || !now.can(MemberPower.feeRead)) {
      return AppScreen(
        title: 'أسعار التوصيل',
        onBack: () => backFromBusiness(context),
        children: const [Notice('لا يمكنك عرض الأسعار في هذا الحساب.')],
      );
    }
    return _Stores(now, key: ValueKey(now.memberId));
  }
}

class _Stores extends ConsumerStatefulWidget {
  const _Stores(this.now, {super.key});
  final MemberNow now;

  @override
  ConsumerState<_Stores> createState() => _StoresState();
}

class _StoresState extends ConsumerState<_Stores> {
  int? _choice;
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final stores = widget.now.stores;
    final id = stores.any((s) => s.id == _choice) ? _choice : stores.firstOrNull?.id;
    final provider = _prices((member: widget.now.memberId, store: id));
    final prices = ref.watch(provider);
    final canDownload = widget.now.can(MemberPower.exportsDownload);
    return AppScreen(
      title: 'أسعار التوصيل',
      onBack: () => backFromBusiness(context),
      actions: [
        if (prices.value case final result? when canDownload)
          DownloadAction('my-prices', filters: {'storeId': ?result.storeId}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      below: SearchBox(
        hint: 'محافظة أو منطقة',
        query: _query,
        onSearch: (value) => setState(() => _query = value),
      ),
      sliver: prices.value == null
          ? const SliverToBoxAdapter()
          : _Table(prices.value!, _keyOf(_query), key: ValueKey(prices.value!.storeId)),
      children: [
        if (stores.length > 1)
          ChoiceChips<int>(
            options: [for (final store in stores) (store.id, store.name)],
            chosen: id,
            onChoose: (value) => setState(() => _choice = value),
          ),
        Loaded(
          prices,
          onRetry: () => ref.invalidate(provider),
          builder: (data) => _Summary(data, _query.isNotEmpty && canDownload),
        ),
      ],
    );
  }
}

String _keyOf(String text) => text
    .trim()
    .toLowerCase()
    .replaceAll(RegExp(r'[\sـً-ٰٟ]'), '')
    .replaceAll(RegExp('[أإآٱ]'), 'ا')
    .replaceAll(RegExp('[ىی]'), 'ي')
    .replaceAll('ة', 'ه')
    .replaceAll('ک', 'ك');

class _Summary extends StatelessWidget {
  const _Summary(this.data, this.explainDownload);
  final OwnPrices data;
  final bool explainDownload;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        Text(
          [?data.storeName, data.branchName, 'بالدينار العراقي'].join(' · '),
          style: Texts.strong,
        ),
        if (data.agreedUntil case final end?)
          Notice('أقرب انتهاء لسعر متفق عليه يوم ${formatDate(end)}.', tone: Tone.warn),
        if (explainDownload)
          Text(
            'التنزيل يشمل كل أسعار المتجر.',
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
        Text(
          'اضغط على السعر لحساب الصافي. البحث يشمل المحافظات والمناطق ذات السعر المختلف.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}

class _Table extends StatelessWidget {
  const _Table(this.data, this.query, {super.key});
  final OwnPrices data;
  final String query;

  @override
  Widget build(BuildContext context) {
    // افصل كل استثناء عن رأس محافظته كي لا تُبنى مئات المناطق عند إظهار أول سعر.
    final rows = <(OwnGovernoratePrice, OwnGovernoratePriceArea?)>[];
    for (final gov in data.governorates) {
      final whole = _keyOf(gov.governorate.label).contains(query);
      if (whole) rows.add((gov, null));
      for (final area in gov.areas) {
        if (whole || _keyOf(area.name).contains(query)) rows.add((gov, area));
      }
    }
    if (rows.isEmpty) {
      return SliverToBoxAdapter(
        child: Notice(
          query.isEmpty ? 'لا توجد أسعار حالياً.' : 'لا توجد محافظة أو منطقة استثنائية بهذا الاسم.',
        ),
      );
    }
    return SliverList.builder(
      itemCount: rows.length,
      itemBuilder: (context, index) {
        final (gov, area) = rows[index];
        final name = gov.governorate.label;
        if (area != null) {
          return Padding(
            key: ObjectKey(area),
            padding: const EdgeInsets.only(bottom: 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 5,
              children: [
                Text(
                  '$name · سعر خاص بالمنطقة',
                  style: Texts.small.copyWith(color: context.palette.muted),
                ),
                _Rate(area.name, area.fee, area.returnFee, area.isAgreed),
              ],
            ),
          );
        }
        return Padding(
          key: ValueKey(gov.governorate),
          padding: const EdgeInsets.only(bottom: 14),
          child: AppCard(
            isRaised: true,
            children: [
              Semantics(header: true, child: Text(name, style: Texts.title)),
              if (gov.center case final p?)
                _Rate('المركز', p.fee, p.returnFee, p.isAgreed)
              else
                const Text('المركز · غير مسعّر'),
              if (gov.outskirts case final p?)
                _Rate('الأطراف', p.fee, p.returnFee, p.isAgreed)
              else
                const Text('الأطراف · غير مسعّرة'),
            ],
          ),
        );
      },
    );
  }
}

class _Rate extends StatefulWidget {
  const _Rate(this.name, this.fee, this.back, this.agreed);
  final String name;
  final int fee;
  final int back;
  final bool agreed;

  @override
  State<_Rate> createState() => _RateState();
}

class _RateState extends State<_Rate> {
  bool _open = false;
  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Material(
      color: palette.wash,
      borderRadius: Shape.control,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            borderRadius: Shape.control,
            onTap: () => setState(() => _open = !_open),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 4,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text(widget.name, style: Texts.strong)),
                      Icon(
                        _open ? LucideIcons.chevronUp : LucideIcons.chevronDown,
                        color: palette.link,
                      ),
                    ],
                  ),
                  if (widget.agreed)
                    Text('سعر متفق عليه', style: Texts.small.copyWith(color: palette.good)),
                  AmountLine('التوصيل', widget.fee),
                  AmountLine('الراجع', widget.back),
                ],
              ),
            ),
          ),
          if (_open) _Estimate(widget.fee),
        ],
      ),
    );
  }
}

class _Estimate extends StatefulWidget {
  const _Estimate(this.fee);
  final int fee;
  @override
  State<_Estimate> createState() => _EstimateState();
}

class _EstimateState extends State<_Estimate> {
  final _amount = TextEditingController();
  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final amount = int.tryParse(digitsOf(_amount.text));
    final net = amount == null ? null : amount - widget.fee;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          AppField(
            'التحصيل من الزبون',
            controller: _amount,
            kind: FieldKind.amount,
            onChanged: (_) => setState(() {}),
          ),
          if (net != null)
            AmountLine(
              net < 0 ? 'الفرق عليك' : 'الصافي التقديري',
              net.abs(),
              isMain: true,
              isDifference: net < 0,
            ),
          Text(
            'تقدير عند التسليم بخصم أجرة التوصيل فقط، دون أجرة الراجع أو أي رسوم أخرى. لا يُحفظ المبلغ.',
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
        ],
      ),
    );
  }
}
