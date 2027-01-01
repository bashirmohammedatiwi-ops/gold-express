import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';

typedef ReportPeriod = ({String from, String to, int? storeId});

String iraqDay(DateTime at) =>
    at.toUtc().add(const Duration(hours: 3)).toIso8601String().substring(0, 10);

extension ReportDays on ReportPeriod {
  Map<String, Object> get query => {'from': from, 'to': to, 'storeId': ?storeId};
  String get label => from == to ? formatDay(from) : '${formatDay(from)} – ${formatDay(to)}';
  ReportPeriod get preceding {
    final days = DateTime.parse('${to}T00Z').difference(DateTime.parse('${from}T00Z')).inDays + 1;
    return (from: addDays(from, -days), to: addDays(from, -1), storeId: storeId);
  }
}

enum PeriodPreset {
  today('اليوم'),
  week('آخر 7 أيام'),
  month('هذا الشهر'),
  pastMonth('الشهر الماضي'),
  thirty('آخر 30 يوماً'),
  ninety('آخر 90 يوماً');

  const PeriodPreset(this.label);
  final String label;
  ReportPeriod of(String day, int? storeId) {
    final first = '${day.substring(0, 7)}-01';
    final end = addDays(first, -1);
    final from = switch (this) {
      today => day,
      week => addDays(day, -6),
      thirty => addDays(day, -29),
      ninety => addDays(day, -89),
      month => first,
      pastMonth => '${end.substring(0, 7)}-01',
    };
    return (from: from, to: this == pastMonth ? end : day, storeId: storeId);
  }
}

final reportProvider = FutureProvider.autoDispose
    .family<OwnBusinessReport, ({int member, ReportPeriod days})>((ref, request) async {
      if (ref.watch(workplaceProvider) != request.member) {
        throw StateError('تغيّر مكان العمل');
      }
      final period = request.days;
      final data = await ref.read(apiProvider).get('/merchant-app/report', period.query);
      return OwnBusinessReport.fromJson(data);
    });

/// نطاق واحد يشترك فيه كل عدد وقائمة وتنزيل. آخر يوم محسوب ضمن الـ 92.
class PeriodPicker extends StatefulWidget {
  const PeriodPicker(this.initial, this.now, {super.key});
  final MemberNow now;
  final ReportPeriod initial;
  @override
  State<PeriodPicker> createState() => _PeriodPickerState();
}

class _PeriodPickerState extends State<PeriodPicker> {
  late ReportPeriod period = widget.initial;
  final today = iraqDay(DateTime.now());
  Future<void> _range() async {
    final dates = await showDateRangePicker(
      context: context,
      initialEntryMode: DatePickerEntryMode.calendarOnly,
      firstDate: DateTime(1900),
      lastDate: DateTime.parse(today),
      helpText: 'تاريخ إضافة الطلبات',
      saveText: 'اختيار',
      initialDateRange: DateTimeRange(
        start: DateTime.parse(period.from),
        end: DateTime.parse(period.to),
      ),
    );
    if (dates == null || !mounted) return;
    setState(
      () => period = (
        from: dates.start.toIso8601String().substring(0, 10),
        to: dates.end.toIso8601String().substring(0, 10),
        storeId: period.storeId,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final long = period.to.compareTo(addDays(period.from, 91)) > 0;
    final choices = <ReportPeriod, String>{};
    for (final preset in PeriodPreset.values) {
      choices.putIfAbsent(preset.of(today, period.storeId), () => preset.label);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        ChoiceChips<ReportPeriod>(
          chosen: period,
          wraps: true,
          options: [for (final entry in choices.entries) (entry.key, entry.value)],
          onChoose: (v) => setState(() => period = v),
        ),
        AppButton(
          period.label,
          icon: LucideIcons.calendarDays,
          kind: ButtonKind.plain,
          onPressed: _range,
        ),
        if (long) const Notice('اختر 92 يوماً أو أقل', tone: Tone.warn),
        if (widget.now.stores.length > 1) ...[
          const Text('المتجر', style: Texts.strong),
          ChoiceChips<int?>(
            chosen: period.storeId,
            wraps: true,
            options: [(null, 'كل المتاجر'), for (final s in widget.now.stores) (s.id, s.name)],
            onChoose: (id) =>
                setState(() => period = (from: period.from, to: period.to, storeId: id)),
          ),
        ],
        AppButton(
          'اعرض التقرير',
          kind: ButtonKind.gold,
          onPressed: long ? null : () => Navigator.pop(context, period),
        ),
      ],
    );
  }
}
