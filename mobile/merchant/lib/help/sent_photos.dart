import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

class FromLibrary extends StatelessWidget {
  const FromLibrary(this.onTake, {super.key});
  final void Function(PhotoSource source) onTake;

  @override
  Widget build(BuildContext context) => AppButton(
    'اختر من صور الهاتف',
    kind: ButtonKind.quiet,
    isSmall: true,
    onPressed: () => onTake(PhotoSource.library),
  );
}

/// ما وصل من الصور، وكل واحدة تُحذف. next مكان التي بعدها
class SentPhotos extends StatelessWidget {
  const SentPhotos(this.photos, {super.key, required this.side, required this.onRemove, this.next});
  final Map<int, TakenPhoto> photos;
  final double side;
  final ValueChanged<int> onRemove;
  final Widget? next;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 10,
    runSpacing: 10,
    children: [
      for (final (index, MapEntry(key: id, value: photo)) in photos.entries.indexed)
        _Sent(photo, 'الصورة ${index + 1}', side: side, onRemove: () => onRemove(id)),
      ?next,
    ],
  );
}

class _Sent extends StatelessWidget {
  const _Sent(this.photo, this.label, {required this.side, required this.onRemove});
  final TakenPhoto photo;
  final String label;
  final double side;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      PhotoTile(AsyncData(photo.bytes), label: label, side: side),
      PositionedDirectional(
        top: 0,
        end: 0,
        child: IconButton(
          tooltip: 'احذف $label',
          icon: const Icon(LucideIcons.x, size: 18),
          style: IconButton.styleFrom(
            backgroundColor: context.palette.panel.withValues(alpha: 0.9),
            foregroundColor: context.palette.bad,
          ),
          onPressed: onRemove,
        ),
      ),
    ],
  );
}
