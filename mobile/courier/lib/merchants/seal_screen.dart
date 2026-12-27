import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'count.dart';

/// قيمة عالية: صورة ما فيها، ورقم الختم على كيسها، ثم تُرسل للمدير
class SealScreen extends ConsumerStatefulWidget {
  const SealScreen(this.check, {super.key, required this.count, required this.onDone});
  final PickupCheck check;
  final CountOf count;
  final VoidCallback onDone;

  @override
  ConsumerState<SealScreen> createState() => _SealScreenState();
}

class _SealScreenState extends ConsumerState<SealScreen> with Submitting {
  static const _shortest = 4;
  static const _longest = 20;

  final _seal = TextEditingController();
  TakenPhoto? _photo;

  @override
  void dispose() {
    _seal.dispose();
    super.dispose();
  }

  Future<void> _take() async {
    final photo = await ref.read(takePhotoProvider)(PhotoSource.camera);
    if (photo != null && mounted) setState(() => _photo = photo);
  }

  Future<void> _send(TakenPhoto photo) => submit(() async {
    await widget.count.askManager(widget.check.number, photo, _seal.text);
    widget.onDone();
  });

  Future<void> _leave() => submit(() async {
    await widget.count.leave(widget.check.number);
    widget.onDone();
  });

  @override
  Widget build(BuildContext context) {
    final photo = _photo;
    return AppScreen(
      title: 'قيمتها ${formatNumber(widget.check.value!)}',
      subtitle: '${widget.check.name}، تحتاج موافقة المدير',
      onBack: widget.onDone,
      footer: [
        ?failureNotice,
        AppButton(
          'أرسلها للمدير',
          kind: ButtonKind.gold,
          icon: LucideIcons.send,
          isBusy: isBusy,
          onPressed: photo == null || _seal.text.length < _shortest ? null : () => _send(photo),
        ),
        AppButton('اتركها عند التاجر', kind: ButtonKind.plain, onPressed: isBusy ? null : _leave),
      ],
      children: [
        if (photo == null) ...[
          const Text('صوّر ما فيها قبل أن يُغلق الكيس.', style: Texts.strong),
          AppButton('صوّرها', kind: ButtonKind.plain, icon: LucideIcons.camera, onPressed: _take),
        ] else
          Row(
            spacing: 14,
            children: [
              PhotoTile(AsyncData(photo.bytes), label: 'صورة ما فيها', onTap: _take),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'صورة ما فيها جاهزة',
                      style: Texts.strong.copyWith(color: context.palette.good),
                    ),
                    const Text('أغلق الكيس بختم الآن'),
                  ],
                ),
              ),
            ],
          ),
        AppField(
          'رقم الختم على الكيس',
          controller: _seal,
          kind: FieldKind.serial,
          digits: _longest,
          error: errorOf('seal'),
          onChanged: (_) => setState(() {}),
        ),
      ],
    );
  }
}
