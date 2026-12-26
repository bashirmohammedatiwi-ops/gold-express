import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

String photoPath(int id) => '/merchant-app/photos/$id';

/// يصوّر ويرفع كل صورة وحدها، فلا يضيع ما وصل إذا انقطع الإنترنت
class PhotoCard extends ConsumerStatefulWidget {
  const PhotoCard(this.label, {super.key, this.needed = 0, required this.onChanged});
  final String label;

  /// صفر إذا كانت اختيارية
  final int needed;

  /// أرقام ما وصل السيرفر
  final ValueChanged<List<int>> onChanged;

  @override
  ConsumerState<PhotoCard> createState() => _PhotoCardState();
}

class _PhotoCardState extends ConsumerState<PhotoCard> with Submitting {
  final _sent = <int, TakenPhoto>{};

  /// التُقطت ولم تصل بعد
  TakenPhoto? _waiting;
  bool _isSame = false;

  Future<void> _take(PhotoSource source) async {
    final photo = await ref.read(takePhotoProvider)(source);
    if (mounted && photo != null) await _send(photo);
  }

  Future<void> _send(TakenPhoto photo) async {
    setState(() {
      _waiting = photo;
      _isSame = false;
    });
    await submit(() async {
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
      _isSame = _sent.containsKey(saved.id);
      _sent[saved.id] = photo;
      _waiting = null;
    });
    _tell();
  }

  void _remove(int id) {
    setState(() => _sent.remove(id));
    _tell();
  }

  void _tell() {
    if (mounted) widget.onChanged([..._sent.keys]);
  }

  @override
  Widget build(BuildContext context) {
    final PhotoCard(:needed, :label) = widget;
    final isReady = needed > 0 && _sent.length >= needed;
    return AppCard(
      children: [
        Row(
          children: [
            Expanded(child: Text(label, style: Texts.strong)),
            if (needed > 0) Text('${_sent.length} من $needed', style: Texts.strong),
          ],
        ),
        if (_sent.isNotEmpty)
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final (index, MapEntry(key: id, value: photo)) in _sent.entries.indexed)
                _Sent(photo, 'الصورة ${index + 1}', onRemove: () => _remove(id)),
            ],
          ),
        if (_isSame) const Notice('هذه الصورة نفسها. صوّر غيرها.', tone: Tone.warn),
        ?failureNotice,
        if (failure case ApiFailure(:final fields) when fields.isNotEmpty)
          Notice(fields.values.first, tone: Tone.bad),
        if (_waiting case final photo? when failure?.status == 0)
          AppButton('أعد إرسال الصورة', isBusy: isBusy, onPressed: () => _send(photo))
        else if (_sent.length < mostPhotos) ...[
          AppButton(
            isReady || _sent.isNotEmpty && needed == 0 ? 'صوّر غيرها' : 'صوّر',
            icon: LucideIcons.camera,
            kind: needed == 0 || isReady ? ButtonKind.plain : ButtonKind.brand,
            isBusy: isBusy,
            onPressed: () => _take(PhotoSource.camera),
          ),
          if (!isBusy)
            AppButton(
              'اختر من صور الهاتف',
              kind: ButtonKind.quiet,
              isSmall: true,
              onPressed: () => _take(PhotoSource.library),
            ),
        ],
      ],
    );
  }
}

class _Sent extends StatelessWidget {
  const _Sent(this.photo, this.label, {required this.onRemove});
  final TakenPhoto photo;
  final String label;
  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) => Stack(
    children: [
      PhotoTile(AsyncData(photo.bytes), label: label),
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
