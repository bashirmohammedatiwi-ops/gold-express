import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'report_breakdown.dart';

typedef OpenShipments = void Function(String title, Map<String, Object> filters);

enum _Group {
  channel('قنوات البيع'),
  area('المحافظات'),
  store('المتاجر'),
  reason('أسباب الراجع');

  const _Group(this.label);
  final String label;
}

class _Line {
  const _Line(this.name, this.value, this.filters, {this.note, this.store});
  final String name;
  final String? note;
  final String? store;
  final int value;
  final Map<String, Object>? filters;
}

class ReportSplit extends StatefulWidget {
  const ReportSplit(this.data, this.open, {super.key, required this.hideMoney});
  final OwnBusinessReport data;
  final OpenShipments? open;
  final bool hideMoney;
  @override
  State<ReportSplit> createState() => _ReportSplitState();
}

class _ReportSplitState extends State<ReportSplit> {
  _Group _group = _Group.channel;
  ReportMeasure _metric = ReportMeasure.orders;
  static const _page = 6;
  int _limit = _page;
  String _query = '';

  @override
  void didUpdateWidget(ReportSplit oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.hideMoney && _metric == ReportMeasure.collected) {
      _metric = ReportMeasure.orders;
      _limit = _page;
    }
  }

  String _stats(int delivered, int returned) =>
      'وصلت ${formatNumber(delivered)} · رجعت ${formatNumber(returned)}';
  List<_Line> _lines(ReportMeasure metric) {
    final report = widget.data;
    int count(int created, int arrived, int returned) => switch (metric) {
      ReportMeasure.arrived => arrived,
      ReportMeasure.returned => returned,
      _ => created,
    };
    return switch (_group) {
      _Group.channel => [
        for (final channel in report.channels)
          _Line(
            channel.channelName ?? 'بلا قناة',
            switch (metric) {
              ReportMeasure.orders => channel.created,
              ReportMeasure.arrived => channel.arrived,
              ReportMeasure.returned => channel.returned,
              ReportMeasure.pieces => channel.pieces,
              ReportMeasure.collected => channel.collected,
            },
            {'channel': channel.channelId ?? 'none', ...metric.filters},
            store: channel.storeName,
            note: [?channel.storeName, _stats(channel.arrived, channel.returned)].join(' · '),
          ),
      ],
      _Group.area => [
        for (final area in report.governorates)
          _Line(
            area.governorate.label,
            count(area.created, area.arrived, area.returned),
            {'governorate': area.governorate.code, ...metric.filters},
            note: _stats(area.arrived, area.returned),
          ),
      ],
      _Group.store => [
        for (final store in report.stores)
          _Line(
            store.storeName ?? 'بلا متجر',
            count(store.created, store.arrived, store.returned),
            store.storeId == null ? null : {'storeId': store.storeId!, ...metric.filters},
            note: _stats(store.arrived, store.returned),
          ),
      ],
      _Group.reason => [
        for (final r in report.reasons)
          _Line(
            r.text,
            r.count,
            r.reason == null || r.reason == FailureReason.unknown
                ? null
                : {'reason': r.reason!.code, 'mark': 'returned'},
          ),
      ],
    };
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final metric = _metric;
    final all = _lines(metric);
    // البحث والتوسيع يغيّران الصفوف المعروضة فقط، وتبقى الحصّة من كامل الفترة.
    final total = all.fold<int>(0, (sum, row) => sum + row.value);
    final rows =
        all.where((line) => _query.isEmpty || reportMatches(_query, line.name, line.store)).toList()
          ..sort((a, b) {
            final byNumber = b.value.compareTo(a.value);
            if (byNumber != 0) return byNumber;
            final byName = a.name.compareTo(b.name);
            return byName == 0 ? (a.store ?? '').compareTo(b.store ?? '') : byName;
          });
    final open = widget.hideMoney ? null : widget.open;
    final color = _group == _Group.reason || metric == ReportMeasure.returned
        ? p.back
        : metric == ReportMeasure.arrived
        ? p.good
        : p.brand;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        const SectionTitle('تفاصيل الأداء'),
        ChoiceChips<_Group>(
          options: [for (final option in _Group.values) (option, option.label)],
          wraps: true,
          chosen: _group,
          onChoose: (value) => setState(() {
            if (_group == value) return;
            _group = value;
            _query = '';
            _metric = ReportMeasure.orders;
            _limit = _page;
          }),
        ),
        if (_group != _Group.reason && all.isNotEmpty)
          ChoiceChips<ReportMeasure>(
            options: [
              for (final option in ReportMeasure.values)
                if (switch (option) {
                  ReportMeasure.collected => _group == _Group.channel && !widget.hideMoney,
                  ReportMeasure.pieces => _group == _Group.channel,
                  _ => true,
                })
                  (option, option.label),
            ],
            chosen: metric,
            wraps: true,
            onChoose: (v) => setState(() {
              _metric = v;
              _limit = _page;
            }),
          ),
        if (all.length > _page || _query.isNotEmpty)
          SearchBox(
            key: ValueKey(_group),
            query: _query,
            hint: switch (_group) {
              _Group.channel => 'القناة أو المتجر',
              _Group.area => 'اسم المحافظة',
              _Group.store => 'اسم المتجر',
              _Group.reason => 'سبب الراجع',
            },
            onSearch: (query) => setState(() {
              _query = query;
              _limit = _page;
            }),
          ),
        if (rows.isNotEmpty)
          Text(
            'من الأعلى إلى الأقل · كل شريط حصّة من إجمالي ${_group == _Group.reason ? 'الراجع' : metric.label} في الفترة.',
            style: Texts.small.copyWith(color: p.muted),
          ),
        if (all.length > _page || _query.isNotEmpty)
          Text(
            'النتائج ${rows.length} من ${all.length} · المعروض ${rows.take(_limit).length}',
            style: Texts.small,
          ),
        if (rows.isEmpty)
          Text(
            _query.isNotEmpty
                ? 'لم نجد اسماً مطابقاً.'
                : _group == _Group.reason
                ? 'لا توجد رواجع لهذه الفترة.'
                : 'لا توجد بيانات لهذا الاختيار.',
          ),
        if (rows.isNotEmpty)
          AppCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            spacing: 0,
            children: [
              for (final line in rows.take(_limit))
                InkWell(
                  borderRadius: Shape.control,
                  onTap: line.filters == null || open == null
                      ? null
                      : () => open(line.name, line.filters!),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      spacing: 6,
                      children: [
                        Wrap(
                          alignment: WrapAlignment.spaceBetween,
                          spacing: 6,
                          children: [
                            Text(line.name, style: Texts.strong),
                            Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Flexible(
                                  child: Text(
                                    '${formatNumber(line.value)}${metric == ReportMeasure.collected ? ' د.ع' : ''}',
                                    style: Texts.strong.copyWith(color: p.link),
                                  ),
                                ),
                                if (line.filters != null && open != null)
                                  Icon(LucideIcons.chevronLeft, size: 18, color: p.link),
                              ],
                            ),
                          ],
                        ),
                        ExcludeSemantics(
                          child: LinearProgressIndicator(
                            value: total == 0 ? 0 : line.value / total,
                            minHeight: 7,
                            borderRadius: Shape.pill,
                            backgroundColor: p.line,
                            color: color,
                          ),
                        ),
                        if (line.note case final note?)
                          Text(note, style: Texts.small.copyWith(color: p.muted)),
                      ],
                    ),
                  ),
                ),
            ],
          ),
        if (_limit > _page)
          AppButton(
            'عرض أول 6',
            kind: ButtonKind.quiet,
            onPressed: () => setState(() => _limit = _page),
          ),
        if (rows.length > _limit)
          AppButton(
            'عرض المزيد',
            kind: ButtonKind.quiet,
            onPressed: () => setState(() => _limit += _page),
          ),
      ],
    );
  }
}
