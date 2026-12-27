import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../help/taking_photos.dart';
import '../shipments/shipment_data.dart';

/// صورة الطرد قبل أن يأخذه المندوب. اختيارية، وترجع إليها إذا اختلفتما
class ParcelPhotos extends StatelessWidget {
  const ParcelPhotos(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) {
    final OwnShipment(:photos, :mayPhoto, :number) = shipment;
    if (photos.isEmpty && !mayPhoto) return const SizedBox.shrink();
    return AppCard(
      children: [
        Text(photos.isEmpty ? 'صورة الطرد' : 'صورته قبل التسليم لنا', style: Texts.strong),
        if (photos.isEmpty)
          const Text('صوّره مغلّفاً إذا أردت. تنفعك إذا وصل تالفاً أو ناقصاً.')
        else
          PhotoStrip([for (final photo in photos) photoPath(photo.id)]),
        if (mayPhoto) TakeParcelPhoto(number, isFirst: photos.isEmpty),
      ],
    );
  }
}

/// يصوّر الآن من الكاميرا وحدها: صورة قديمة لا تثبت كيف سلّمه
class TakeParcelPhoto extends ConsumerStatefulWidget {
  const TakeParcelPhoto(this.number, {super.key, this.name, this.isFirst = true});
  final String number;

  /// غائب في صفحة الشحنة نفسها
  final String? name;
  final bool isFirst;

  @override
  ConsumerState<TakeParcelPhoto> createState() => _TakeParcelPhotoState();
}

class _TakeParcelPhotoState extends ConsumerState<TakeParcelPhoto> with Submitting {
  /// التُقطت ولم تصل بعد، ومعها شحنتها: قد يمسح غيرها قبل أن يعيد الإرسال
  ({String number, TakenPhoto photo})? _waiting;

  /// ما وصل من طرد لا صفحة له هنا يعرضها، ليعرف من صوّره أنها عنده
  ({String number, TakenPhoto photo})? _saved;

  @override
  void didUpdateWidget(TakeParcelPhoto old) {
    super.didUpdateWidget(old);
    // رفض صورة الطرد الذي قبله لا يخص هذا
    if (old.number != widget.number && _waiting == null) failure = null;
  }

  Future<void> _take() async {
    final number = widget.number;
    final photo = await ref.read(takePhotoProvider)(PhotoSource.camera);
    if (mounted && photo != null) await _send((number: number, photo: photo));
  }

  Future<void> _send(({String number, TakenPhoto photo}) taken) async {
    _waiting = taken;
    final isDone = await submit(
      () => ref
          .read(apiProvider)
          .upload(
            '/merchant-app/shipments/${taken.number}/photos',
            taken.photo.bytes,
            mimeType: taken.photo.mimeType,
            query: {'takenAt': taken.photo.takenAt?.toUtc().toIso8601String()},
          ),
    );
    // ما رفضه السيرفر لا يُعاد. ينتظر ما لم يصله وحده
    if (isDone || failure?.status != 0) _waiting = null;
    if (!mounted || !isDone) return;
    setState(() => _saved = taken);
    ref.invalidate(shipmentProvider(taken.number));
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      ?failureNotice,
      if (failure case ApiFailure(:final fields) when fields.isNotEmpty)
        Notice(fields.values.first, tone: Tone.bad),
      if (_waiting case final taken? when failure?.status == 0)
        AppButton('أعد إرسال الصورة', isBusy: isBusy, onPressed: () => _send(taken))
      else
        Row(
          spacing: 10,
          children: [
            // بجانب الزر لا فوقه: من يعدّ يرى تحتهما ما بقي
            if (_saved case final saved? when widget.name != null && saved.number == widget.number)
              PhotoTile(AsyncData(saved.photo.bytes), label: 'صورة طرد ${widget.name}', side: 54),
            Expanded(
              child: AppButton(
                switch (widget.name) {
                  final name? when _saved?.number == widget.number => 'صورة ثانية لطرد $name',
                  final name? => 'صوّر طرد $name',
                  null => widget.isFirst ? 'صوّر الطرد' : 'أضف صورة',
                },
                icon: LucideIcons.camera,
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: _take,
              ),
            ),
          ],
        ),
    ],
  );
}
