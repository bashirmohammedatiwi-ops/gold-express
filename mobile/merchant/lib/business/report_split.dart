import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

typedef OpenShipments = void Function(String title, Map<String, Object> filters);

enum _Group {
  channel('قنوات البيع'),
  area('المحافظات'),
  store('المتاجر'),
  reason('أسباب الراجع');

  const _Group(this.label);
  final String label;
}

enum _Metric {
  orders('الشحنات'),
  pieces('القطع'),
  collected('التحصيل');

  const _Metric(this.label);
  final String label;
}

class _Line {
  const _Line(this.name, this.value, this.filters, {this.note});
  final String name;
  final String? note;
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
  _Metric _metric = _Metric.orders;
  int _limit = 6;

  String _stats(int delivered, int returned) =>
      'وصلت ${formatNumber(delivered)} · رجعت ${formatNumber(returned)}';
  List<_Line> _lines(_Metric metric) {
    final report = widget.data;
    return switch (_group) {
      _Group.channel => [
        for (final channel in report.channels)
          _Line(
            channel.channelName ?? 'بلا قناة',
            switch (metric) {
              _Metric.orders => channel.created,
              _Metric.pieces => channel.pieces,
              _Metric.collected => channel.collected,
            },
            {
              'channel': channel.channelId ?? 'none',
              'mark': 'created',
              if (metric == _Metric.collected) 'place': 'arrived',
            },
            note: [?channel.storeName, _stats(channel.arrived, channel.returned)].join(' · '),
          ),
      ],
      _Group.area => [
        for (final area in report.governorates)
          _Line(area.governorate.label, area.created, {
            'governorate': area.governorate.code,
            'mark': 'created',
          }, note: _stats(area.arrived, area.returned)),
      ],
      _Group.store => [
        for (final store in report.stores)
          _Line(
            store.storeName ?? 'بلا متجر',
            store.created,
            store.storeId == null ? null : {'storeId': store.storeId!, 'mark': 'created'},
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
    final metric = _group != _Group.channel || (widget.hideMoney && _metric == _Metric.collected)
        ? _Metric.orders
        : _metric;
    final rows = _lines(metric)
      ..sort((a, b) {
        final c = b.value.compareTo(a.value);
        return c != 0 ? c : a.name.compareTo(b.name);
      });
    final max = rows.firstOrNull?.value ?? 0;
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
            _group = value;
            _limit = 6;
          }),
        ),
        if (_group == _Group.channel)
          ChoiceChips<_Metric>(
            options: [
              for (final option in _Metric.values)
                if (!widget.hideMoney || option != _Metric.collected) (option, option.label),
            ],
            chosen: metric,
            wraps: true,
            onChoose: (v) => setState(() {
              _metric = v;
              _limit = 6;
            }),
          ),
        if (rows.isEmpty)
          Text(
            _group == _Group.reason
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
                  onTap: line.filters == null || widget.open == null
                      ? null
                      : () => widget.open!(line.name, line.filters!),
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
                                    '${formatNumber(line.value)}${metric == _Metric.collected ? ' د.ع' : ''}',
                                    style: Texts.strong.copyWith(color: p.link),
                                  ),
                                ),
                                if (line.filters != null && widget.open != null)
                                  Icon(LucideIcons.chevronLeft, size: 18, color: p.link),
                              ],
                            ),
                          ],
                        ),
                        ExcludeSemantics(
                          child: LinearProgressIndicator(
                            value: max == 0 ? 0 : line.value / max,
                            minHeight: 7,
                            borderRadius: Shape.pill,
                            backgroundColor: p.line,
                            color: _group == _Group.reason ? p.back : p.brand,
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
        if (rows.length > _limit)
          AppButton(
            'عرض المزيد',
            kind: ButtonKind.quiet,
            onPressed: () => setState(() => _limit += 6),
          ),
      ],
    );
  }
}
