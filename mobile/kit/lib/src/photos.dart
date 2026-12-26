import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import 'api.dart';
import 'contracts.g.dart';

enum PhotoSource { camera, library }

class TakenPhoto {
  const TakenPhoto(this.bytes, {this.takenAt});
  final Uint8List bytes;

  /// null لصورة من صور الهاتف، فلا نعرف متى التُقطت
  final DateTime? takenAt;

  /// من أول بايتات الملف، لأن اسمه لا يقول الحقيقة دائماً
  String get mimeType => switch (bytes) {
    [0x89, 0x50, ...] => 'image/png',
    [0x52, 0x49, 0x46, 0x46, ...] => 'image/webp',
    _ => 'image/jpeg',
  };
}

/// يصغّرها الهاتف قبل رفعها، فتصل نحو 200 كيلوبايت بدل ملايين
Future<TakenPhoto?> _take(PhotoSource source) async {
  final fromCamera = source == PhotoSource.camera;
  final file = await ImagePicker().pickImage(
    source: fromCamera ? ImageSource.camera : ImageSource.gallery,
    maxWidth: photoSide.toDouble(),
    maxHeight: photoSide.toDouble(),
    imageQuality: 80,
    requestFullMetadata: false,
  );
  if (file == null) return null;
  return TakenPhoto(await file.readAsBytes(), takenAt: fromCamera ? DateTime.now() : null);
}

/// الكاميرا الحقيقية. الاختبارات تضع مكانها صورة جاهزة
final takePhotoProvider = Provider<Future<TakenPhoto?> Function(PhotoSource)>((ref) => _take);

/// صورة محفوظة عندنا، بعنوانها في السيرفر
typedef SavedPhoto = ({String path, bool isSmall});

final savedPhotoProvider = FutureProvider.autoDispose.family<Uint8List, SavedPhoto>((
  ref,
  photo,
) async {
  final file = await ref.read(apiProvider).download(photo.path, {
    'size': photo.isSmall ? 'small' : 'full',
  });
  return file.bytes;
});
