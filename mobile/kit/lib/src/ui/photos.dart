import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../photos.dart';
import 'theme.dart';

/// صور محفوظة عندنا، صغيرة في صف. الضغط على واحدة يفتحها كبيرة
class PhotoStrip extends StatelessWidget {
  const PhotoStrip(this.paths, {super.key});
  final List<String> paths;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 10,
    runSpacing: 10,
    children: [for (final (index, path) in paths.indexed) _Saved(path, 'الصورة ${index + 1}')],
  );
}

class _Saved extends ConsumerWidget {
  const _Saved(this.path, this.label);
  final String path;
  final String label;

  @override
  Widget build(BuildContext context, WidgetRef ref) => PhotoTile(
    ref.watch(savedPhotoProvider((path: path, isSmall: true))),
    label: label,
    onTap: () => Navigator.of(context, rootNavigator: true).push(
      MaterialPageRoute<void>(fullscreenDialog: true, builder: (_) => _FullPhoto(path, label)),
    ),
  );
}

/// مربع فيه صورة. بلا إنترنت يبقى مكانها ظاهراً
class PhotoTile extends StatelessWidget {
  const PhotoTile(this.photo, {super.key, required this.label, this.onTap, this.side = 84});
  final AsyncValue<Uint8List> photo;
  final String label;
  final VoidCallback? onTap;
  final double side;

  @override
  Widget build(BuildContext context) => Semantics(
    button: onTap != null,
    image: true,
    label: label,
    child: Material(
      color: context.palette.sand,
      borderRadius: context.shape.control,
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: SizedBox.square(
          dimension: side,
          child: switch (photo) {
            AsyncValue(:final value?) => Image.memory(value, fit: BoxFit.cover),
            _ => Icon(LucideIcons.image, color: context.palette.muted),
          },
        ),
      ),
    ),
  );
}

class _FullPhoto extends ConsumerWidget {
  const _FullPhoto(this.path, this.label);
  final String path;
  final String label;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final photo = ref.watch(savedPhotoProvider((path: path, isSmall: false)));
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        leading: IconButton(
          icon: const Icon(LucideIcons.x),
          tooltip: 'إغلاق',
          onPressed: () => Navigator.pop(context),
        ),
        title: Text(label, style: Texts.strong.copyWith(color: Colors.white)),
      ),
      body: Center(
        child: switch (photo) {
          AsyncValue(:final value?) => InteractiveViewer(maxScale: 5, child: Image.memory(value)),
          AsyncValue(:final error?) => Text('$error', style: const TextStyle(color: Colors.white)),
          _ => const CircularProgressIndicator(color: Colors.white),
        },
      ),
    );
  }
}
