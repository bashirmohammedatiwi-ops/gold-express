import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

String photoPath(int id) => '/merchant-app/photos/$id';

/// يصوّر ويرفع كل صورة وحدها، فلا يضيع ما وصل إذا انقطع الإنترنت
mixin TakingPhotos<W extends ConsumerStatefulWidget> on ConsumerState<W>, Submitting<W> {
  /// ما وصل السيرفر برقمه
  final sentPhotos = <int, TakenPhoto>{};

  /// التُقطت ولم تصل بعد
  TakenPhoto? _waiting;

  /// أعاد الصورة نفسها، فلا تُعد
  bool isSamePhoto = false;

  /// انقطع الإنترنت وهي في الطريق، فتُرسل من جديد بلا تصوير
  bool get hasUnsentPhoto => _waiting != null && failure?.status == 0;

  Future<void> takePhoto([PhotoSource source = PhotoSource.camera]) async {
    final photo = await ref.read(takePhotoProvider)(source);
    if (mounted && photo != null) await _send(photo);
  }

  Future<void> resendPhoto() async {
    if (_waiting case final photo?) await _send(photo);
  }

  Future<void> _send(TakenPhoto photo) async {
    setState(() {
      _waiting = photo;
      isSamePhoto = false;
    });
    final isSent = await submit(() async {
      final saved = Photo.fromJson(
        await ref
            .read(apiProvider)
            .upload(
              '/merchant-app/photos',
              photo.bytes,
              mimeType: photo.mimeType,
              query: {'takenAt': photo.takenAt?.toUtc().toIso8601String()},
            ),
      );
      isSamePhoto = sentPhotos.containsKey(saved.id);
      sentPhotos[saved.id] = photo;
      _waiting = null;
    });
    if (isSent && mounted) photosChanged();
  }

  void removePhoto(int id) {
    setState(() => sentPhotos.remove(id));
    photosChanged();
  }

  void photosChanged() {}

  /// ما قيل عن آخر صورة: مكررة، أو لم تصل، أو رفضها السيرفر
  List<Widget> get photoNotices => [
    if (isSamePhoto) const Notice('هذه الصورة نفسها. صوّر غيرها.', tone: Tone.warn),
    ?failureNotice,
    if (failure case ApiFailure(:final fields) when _waiting != null && fields.isNotEmpty)
      Notice(fields.values.first, tone: Tone.bad),
  ];
}
