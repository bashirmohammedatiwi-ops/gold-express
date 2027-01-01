import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// كيف يُضاف: يكتبه، أو من رسالة زبونه، أو طلبات كثيرة من ملف
enum Way {
  write('أكتبه'),
  paste('ألصق رسالة الزبون'),
  file('ملف Excel');

  const Way(this.label);
  final String label;
}

class Ways extends StatelessWidget {
  const Ways(this.chosen, {super.key, required this.onChoose});
  final Way chosen;
  final ValueChanged<Way> onChoose;

  @override
  Widget build(BuildContext context) => ChoiceChips<Way>(
    options: [for (final way in Way.values) (way, way.label)],
    chosen: chosen,
    onChoose: onChoose,
  );
}
