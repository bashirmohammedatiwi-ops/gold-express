import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// أين حقلنا في طلبات نظامه
Map<UploadField, String> pathsOf(Intake intake) => {
  for (final IntakeField(:field, :path) in intake.fields) field: path,
};

/// لا تُحفظ المطابقة قبل أن تُختار
List<UploadField> missingIn(Intake intake, Map<UploadField, String> chosen) => [
  for (final field in intake.needed)
    if (!chosen.containsKey(field)) field,
];

/// كل حقل وما وُجد له في آخر طلب، فيعرف بنظرة هل هو في مكانه
class IntakeFieldsCard extends StatelessWidget {
  const IntakeFieldsCard(this.intake, {super.key, required this.chosen, required this.onChange});
  final Intake intake;
  final Map<UploadField, String> chosen;

  /// كلها بعد التغيير. null أثناء الحفظ
  final ValueChanged<Map<UploadField, String>>? onChange;

  Future<void> _choose(BuildContext context, UploadField field) async {
    final path = await showSheet<String>(
      context,
      title: 'أين ${field.label} في هذا الطلب؟',
      child: _Paths(intake.paths, chosen: chosen[field]),
    );
    if (path == null) return;
    final others = {...chosen}..removeWhere((other, at) => other == field || at == path);
    onChange?.call(path == _none ? others : {...others, field: path});
  }

  String? _sampleOf(String? path) =>
      intake.paths.where((one) => one.path == path).firstOrNull?.sample;

  @override
  Widget build(BuildContext context) {
    final missing = missingIn(intake, chosen);
    return AppCard.rows([
      for (final field in [
        ...missing,
        for (final field in UploadField.values)
          if (field != UploadField.unknown && !missing.contains(field)) field,
      ])
        LineRow(
          title: switch (chosen[field]) {
            final path? => _sampleOf(path) ?? 'فارغ في آخر الطلبات',
            null when missing.contains(field) => 'اختر مكانه',
            null => 'ليس في طلباتك',
          },
          note: [field.label, ?chosen[field]].join('، '),
          mark: Dot(
            missing.contains(field)
                ? Tone.bad
                : chosen.containsKey(field)
                ? Tone.good
                : Tone.neutral,
          ),
          onTap: onChange == null ? null : () => _choose(context, field),
        ),
    ]);
  }
}

/// ليس مساراً، فالمسار لا يكون فارغاً
const _none = '';

class _Paths extends StatelessWidget {
  const _Paths(this.paths, {required this.chosen});
  final List<IntakePath> paths;
  final String? chosen;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (final IntakePath(:path, :sample) in paths) _row(context, path, sample, note: path),
      _row(context, _none, 'ليس في طلباتي'),
    ],
  );

  Widget _row(BuildContext context, String path, String title, {String? note}) => LineRow(
    title: title,
    note: note,
    aside: path == (chosen ?? _none)
        ? Icon(LucideIcons.check, color: context.palette.good)
        : const SizedBox.shrink(),
    onTap: () => Navigator.pop(context, path),
  );
}
