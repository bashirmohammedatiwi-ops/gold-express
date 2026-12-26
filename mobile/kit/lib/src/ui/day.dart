import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'theme.dart';

/// يوم بين حدين، كلها كما يرسلها السيرفر: 2026-01-31. until غائب يعني بلا حد قريب
Future<String?> pickDay(
  BuildContext context, {
  required String from,
  String? until,
  String? selected,
}) async {
  final first = DateTime.parse(from);
  final day = await showDatePicker(
    context: context,
    firstDate: first,
    lastDate: until == null ? first.add(const Duration(days: 30)) : DateTime.parse(until),
    initialDate: selected == null ? first : DateTime.parse(selected),
    initialEntryMode: DatePickerEntryMode.calendarOnly,
    helpText: 'اختر اليوم',
  );
  return day?.toIso8601String().substring(0, 10);
}

/// حقل يوم: يُفتح التقويم بضغطة، ولا يُكتب التاريخ
class DayField extends StatelessWidget {
  const DayField(
    this.label, {
    super.key,
    required this.day,
    required this.from,
    required this.onChanged,
    this.until,
    this.error,
  });

  final String label;

  /// null قبل الاختيار
  final String? day;
  final String from;
  final String? until;
  final String? error;
  final ValueChanged<String> onChanged;

  Future<void> _pick(BuildContext context) async {
    final picked = await pickDay(context, from: from, until: until, selected: day);
    if (picked != null) onChanged(picked);
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final day = this.day;
    final note = error ?? (until == null ? null : 'آخر موعد ${formatDay(until!)}');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        Text(label, style: Texts.body.copyWith(fontWeight: FontWeight.w600)),
        OutlinedButton(
          onPressed: () => _pick(context),
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(54),
            backgroundColor: palette.panel,
            foregroundColor: palette.ink,
            side: BorderSide(color: error == null ? palette.controlLine : palette.bad),
            shape: const RoundedRectangleBorder(borderRadius: Corners.control),
          ),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  day == null ? 'اختر اليوم' : formatDay(day),
                  style: Texts.body.copyWith(fontSize: 17),
                ),
              ),
              Icon(LucideIcons.calendar, size: 21, color: palette.link),
            ],
          ),
        ),
        if (note != null)
          Text(
            note,
            style: Texts.small.copyWith(color: error == null ? palette.muted : palette.bad),
          ),
      ],
    );
  }
}
