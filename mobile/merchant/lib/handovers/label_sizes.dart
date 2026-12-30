import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// الملصق العادي يُنزّل بالضغط على المقاس. الفارغ يحتفظ بالاختيار حتى التأكيد.
class LabelSizes extends StatelessWidget {
  const LabelSizes({required this.onChoose, this.selected, super.key});

  final ValueChanged<LabelPaper>? onChoose;
  final LabelPaper? selected;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 8,
    children: [
      Row(
        spacing: 10,
        children: [
          for (final paper in const [LabelPaper.label, LabelPaper.square])
            Expanded(child: _size(context, paper)),
        ],
      ),
      Text(
        selected == null
            ? 'رمز QR يفتح رابط التتبّع. الباركود Code 128 يحمل رقم الشحنة.'
            : 'رمز QR والباركود Code 128 يحملان رقم الملصق نفسه.',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
    ],
  );

  Widget _size(BuildContext context, LabelPaper paper) {
    final p = context.palette;
    final square = paper == LabelPaper.square;
    final active = selected == paper;
    final ink = active ? p.goldText : p.link;
    final choose = onChoose;
    return Semantics(
      button: true,
      enabled: choose != null,
      selected: selected == null ? null : active,
      child: Material(
        color: active ? p.goldWash : p.wash,
        shape: RoundedRectangleBorder(
          borderRadius: Shape.control,
          side: BorderSide(color: active ? Palette.gold : p.line, width: 1.5),
        ),
        child: InkWell(
          borderRadius: Shape.control,
          onTap: choose == null ? null : () => choose(paper),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 12),
            child: Column(
              spacing: 6,
              children: [
                SizedBox(
                  height: 33,
                  child: Center(
                    child: Container(
                      width: 22,
                      height: square ? 22 : 33,
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(4),
                        border: Border.all(color: ink, width: 1.6),
                      ),
                      child: Icon(
                        selected == null
                            ? LucideIcons.download
                            : active
                            ? LucideIcons.check
                            : LucideIcons.scanBarcode,
                        size: 15,
                        color: ink,
                      ),
                    ),
                  ),
                ),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 4,
                    children: [
                      Text(
                        square ? '10 × 10' : '10 × 15',
                        textDirection: TextDirection.ltr,
                        style: Texts.strong.copyWith(color: ink),
                      ),
                      Text('سم', style: Texts.small.copyWith(color: ink)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
