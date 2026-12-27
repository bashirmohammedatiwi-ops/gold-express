import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'count.dart';
import 'count_parts.dart';

/// تغليف ضعيف: يعيده التاجر، أو يوافق على إرسالها هكذا من تطبيقه أو باسمه هنا
class WeakScreen extends StatefulWidget {
  const WeakScreen(this.check, {super.key, required this.count, required this.onDone});
  final PickupCheck check;
  final CountOf count;
  final VoidCallback onDone;

  @override
  State<WeakScreen> createState() => _WeakScreenState();
}

class _WeakScreenState extends State<WeakScreen> with Submitting {
  Future<void> _agreedHere() async {
    final name = await showSheet<String>(
      context,
      title: 'من وافق على إرسالها هكذا؟',
      child: const ReceiverName(label: 'اسم من وافق', agreed: 'وافق أن تُرسل كما هي'),
    );
    if (name == null) return;
    await submit(() async {
      await widget.count.packingAgreed(widget.check.number, name);
      widget.onDone();
    });
  }

  Future<void> _leave() => submit(() async {
    await widget.count.leave(widget.check.number);
    widget.onDone();
  });

  @override
  Widget build(BuildContext context) {
    final isRepacking = widget.check.answer == PickupCheckAnswer.repacks;
    final photo = widget.count.packingPhotos[widget.check.number];
    return AppScreen(
      title: 'تغليف ضعيف',
      subtitle: '${widget.check.name}، خارج العدد حتى يجيب التاجر',
      onBack: widget.onDone,
      footer: [
        ?failureNotice,
        AppButton('أكمل مسح غيرها', onPressed: widget.onDone),
        AppButton('اتركها عند التاجر', kind: ButtonKind.quiet, onPressed: isBusy ? null : _leave),
      ],
      children: [
        if (photo != null)
          Center(
            child: ClipRRect(
              borderRadius: context.shape.card,
              child: Image.memory(
                photo.bytes,
                height: 190,
                fit: BoxFit.contain,
                semanticLabel: 'صورة التغليف',
              ),
            ),
          ),
        Notice(
          isRepacking
              ? 'التاجر يعيد تغليفها. امسحها من جديد عندما يعيدها إليك.'
              : 'وصلت الصورة إلى التاجر. لا تأخذها قبل جوابه. أعاد تغليفها أمامك؟ امسحها من جديد.',
          tone: Tone.warn,
        ),
        if (!isRepacking)
          AppButton(
            'التاجر لا يستعمل التطبيق',
            kind: ButtonKind.plain,
            isBusy: isBusy,
            onPressed: _agreedHere,
          ),
      ],
    );
  }
}
