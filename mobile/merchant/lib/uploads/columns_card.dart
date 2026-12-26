import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// أي عمود في ملفه لكل حقل عندنا. اللازم الذي لم نجده أولاً
class ColumnsCard extends StatelessWidget {
  const ColumnsCard(this.upload, {super.key, required this.onChange});
  final Upload upload;

  /// كل الأعمدة بعد التغيير. null أثناء الحفظ
  final ValueChanged<Map<UploadField, int>>? onChange;

  Map<UploadField, int> get _chosen => {
    for (final UploadColumn(:field, :column) in upload.columns) field: column,
  };

  Future<void> _choose(BuildContext context, UploadField field) async {
    final column = await showSheet<int>(
      context,
      title: 'أين ${field.label} في ملفك؟',
      child: _Columns(upload.headers, chosen: _chosen[field]),
    );
    if (column == null) return;
    // العمود الواحد لحقل واحد، فاختياره هنا يخرجه من غيره
    final others = {..._chosen}..removeWhere((other, at) => other == field || at == column);
    onChange?.call(column == _none ? others : {...others, field: column});
  }

  @override
  Widget build(BuildContext context) {
    final chosen = _chosen;
    final missing = upload.missing;
    return AppCard.rows([
      for (final field in [
        ...missing,
        for (final field in UploadField.values)
          if (field != UploadField.unknown && !missing.contains(field)) field,
      ])
        LineRow(
          label: field.label,
          title: switch (chosen[field]) {
            final column? => upload.headers[column],
            null when missing.contains(field) => 'اختر عموده',
            null => 'ليس في الملف',
          },
          mark: missing.contains(field) ? const Dot(Tone.bad) : null,
          onTap: onChange == null ? null : () => _choose(context, field),
        ),
    ]);
  }
}

const _none = -1;

class _Columns extends StatelessWidget {
  const _Columns(this.headers, {required this.chosen});
  final List<String> headers;
  final int? chosen;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (final (column, header) in [...headers.indexed, (_none, 'ليس في الملف')])
        LineRow(
          title: header,
          aside: column == (chosen ?? _none)
              ? Icon(LucideIcons.check, color: context.palette.good)
              : const SizedBox.shrink(),
          onTap: () => Navigator.pop(context, column),
        ),
    ],
  );
}
