import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'count.dart';
import 'count_parts.dart';

extension AsideState on PickupCheck {
  /// رفضها المدير، فلا شيء يُنتظر منها
  bool get isOpen => answer != PickupCheckAnswer.refused;

  /// عند التاجر أو المدير الآن
  bool get isAsked => answer == null && !needsPhoto;

  String get name => recipientName ?? number;
}

/// شحنة مُسحت ووقفت خارج العدد: ما المطلوب منه، أو ممن ننتظر الجواب
class AsideCard extends StatelessWidget {
  const AsideCard(this.check, {super.key, required this.count});
  final PickupCheck check;
  final CountOf count;

  @override
  Widget build(BuildContext context) => switch (check) {
    PickupCheck(answer: PickupCheckAnswer.refused) => Notice(
      'لم يوافق المدير على شحنة ${check.name}. اتركها عند التاجر.',
      tone: Tone.bad,
    ),
    PickupCheck(kind: PickupCheckKind.value, needsPhoto: true) => _ToSeal(check, count),
    PickupCheck(kind: PickupCheckKind.value) => _Waiting(
      check,
      count,
      title: 'ننتظر موافقة المدير على شحنة ${check.name}',
      note:
          'قيمتها ${formatNumber(check.value!)}، والختم ${check.seal}. أكمل مسح غيرها، '
          'ولا تأخذها قبل الموافقة.',
    ),
    PickupCheck(answer: PickupCheckAnswer.repacks) => _Waiting(
      check,
      count,
      title: 'التاجر يعيد تغليف شحنة ${check.name}',
      note: 'امسحها من جديد عندما يعيدها إليك.',
    ),
    _ => _Waiting(
      check,
      count,
      title: 'خارج العدد: شحنة ${check.name}',
      note:
          'وصلت صورة التغليف إلى التاجر. يعيد تغليفها، أو يوافق على إرسالها هكذا. '
          'لا تأخذها قبل جوابه. أعاد تغليفها أمامك؟ امسحها من جديد.',
      mayAgreeHere: true,
    ),
  };
}

/// قيمة عالية: صورة ما فيها، ورقم الختم على كيسها، ثم تُرسل للمدير
class _ToSeal extends ConsumerStatefulWidget {
  const _ToSeal(this.check, this.count);
  final PickupCheck check;
  final CountOf count;

  @override
  ConsumerState<_ToSeal> createState() => _ToSealState();
}

class _ToSealState extends ConsumerState<_ToSeal> with Submitting {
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

  @override
  Widget build(BuildContext context) {
    final photo = _photo;
    final number = widget.check.number;
    return AppCard(
      tone: CardTone.waiting,
      spacing: 14,
      children: [
        Text('قيمتها ${formatNumber(widget.check.value!)}', style: Texts.title),
        Text('شحنة ${widget.check.name}. تحتاج صورة ما فيها، وختماً، وموافقة المدير.'),
        if (photo == null)
          AppButton('صوّرها', icon: LucideIcons.camera, onPressed: _take)
        else
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: PhotoTile(AsyncData(photo.bytes), label: 'صورة ما فيها', onTap: _take),
          ),
        AppField(
          'رقم الختم على الكيس',
          controller: _seal,
          kind: FieldKind.serial,
          digits: _longest,
          error: errorOf('seal'),
          onChanged: (_) => setState(() {}),
        ),
        ?failureNotice,
        AppButton(
          'أرسلها للمدير',
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: photo == null || _seal.text.length < _shortest
              ? null
              : () => submit(() => widget.count.askManager(number, photo, _seal.text)),
        ),
        AppButton(
          'اتركها عند التاجر',
          kind: ButtonKind.quiet,
          onPressed: isBusy ? null : () => submit(() => widget.count.leave(number)),
        ),
      ],
    );
  }
}

class _Waiting extends StatefulWidget {
  const _Waiting(
    this.check,
    this.count, {
    required this.title,
    required this.note,
    this.mayAgreeHere = false,
  });
  final PickupCheck check;
  final CountOf count;
  final String title;
  final String note;

  /// بلا تطبيق: يوافق أمامه ويُكتب اسمه
  final bool mayAgreeHere;

  @override
  State<_Waiting> createState() => _WaitingState();
}

class _WaitingState extends State<_Waiting> with Submitting {
  Future<void> _agreedHere() async {
    final name = await showSheet<String>(
      context,
      title: 'من وافق على إرسالها هكذا؟',
      child: const ReceiverName(label: 'اسم من وافق', agreed: 'وافق أن تُرسل كما هي'),
    );
    if (name != null) await submit(() => widget.count.packingAgreed(widget.check.number, name));
  }

  @override
  Widget build(BuildContext context) => AppCard(
    tone: CardTone.waiting,
    children: [
      Semantics(liveRegion: true, child: Text(widget.title, style: Texts.strong)),
      Text(widget.note),
      ?failureNotice,
      if (widget.mayAgreeHere)
        AppButton(
          'التاجر لا يستعمل التطبيق',
          kind: ButtonKind.plain,
          isBusy: isBusy,
          onPressed: _agreedHere,
        ),
      AppButton(
        'اتركها عند التاجر',
        kind: ButtonKind.quiet,
        onPressed: isBusy ? null : () => submit(() => widget.count.leave(widget.check.number)),
      ),
    ],
  );
}
