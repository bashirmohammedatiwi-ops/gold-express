import 'package:material_ui/material_ui.dart';

import 'card.dart';
import 'pill.dart';

/// سؤال جوابه نعم أو لا، والسطر كله يبدّله
class YesNoRow extends StatelessWidget {
  const YesNoRow(this.title, {super.key, required this.isOn, required this.onChange, this.note});
  final String title;
  final String? note;
  final bool isOn;

  /// null أثناء الحفظ
  final ValueChanged<bool>? onChange;

  @override
  Widget build(BuildContext context) {
    final onChange = this.onChange;
    return MergeSemantics(
      child: Semantics(
        toggled: isOn,
        child: LineRow(
          title: title,
          note: note,
          aside: ExcludeSemantics(
            child: Pill(isOn ? 'نعم' : 'لا', tone: isOn ? PillTone.good : PillTone.plain),
          ),
          onTap: onChange == null ? null : () => onChange(!isOn),
        ),
      ),
    );
  }
}
