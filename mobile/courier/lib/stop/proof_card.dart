import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../reach.dart';
import 'proofing.dart';

/// رمز الزبون، وما يفعله إذا لم يصل. الصورة، والرمز الذي لا تُسلَّم بلاه، زرهما في أسفل الشاشة
class ProofCard extends ConsumerStatefulWidget {
  const ProofCard(
    this.number, {
    super.key,
    required this.missing,
    required this.branchPhone,
    required this.onGiveUp,
  });
  final String number;
  final Missing missing;
  final String? branchPhone;

  /// لم ينجح شيء، فتعود معه بلا محاولة
  final VoidCallback onGiveUp;

  @override
  ConsumerState<ProofCard> createState() => _ProofCardState();
}

class _ProofCardState extends ConsumerState<ProofCard> with Submitting {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  ProofingOf get _proofing => ref.read(proofingProvider(widget.number).notifier);

  /// يُفحص وحده عندما يكتمل. وإذا صح عاد إلى أول الوصل: لمن، وكم يأخذ
  Future<void> _check() async {
    final scroll = Scrollable.of(context).position;
    if (await submit(() => _proofing.check(_code.text)) && scroll.hasPixels) {
      await scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
    }
  }

  /// البطاقة تطول بحقل الرمز، والحقل هو ما يريده الآن
  void _showAll() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (!mounted) return;
    Scrollable.ensureVisible(
      context,
      duration: const Duration(milliseconds: 250),
      alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
    );
  });

  @override
  Widget build(BuildContext context) {
    ref.listen(proofingProvider(widget.number).select((one) => one.step), (_, _) => _showAll());
    if (widget.missing == Missing.photoToo) {
      return const Notice('الرمز البديل صحيح. صوّر التسليم معه.', tone: Tone.good);
    }
    final proofing = ref.watch(proofingProvider(widget.number));
    final mustHave = widget.missing == Missing.code;
    return AppCard(
      spacing: 14,
      children: [
        Text(_heading(proofing.step, mustHave: mustHave), style: Texts.strong),
        if (proofing.step != CodeStep.start)
          CodeField(
            'رمز الزبون',
            controller: _code,
            digits: codeDigits,
            error: errorOf('code'),
            onFull: _check,
          )
        else if (!mustHave)
          AppButton(
            'أرسل الرمز إلى هاتفه',
            kind: ButtonKind.plain,
            icon: LucideIcons.messageSquare,
            isBusy: proofing.isBusy,
            onPressed: _proofing.send,
          ),
        ?failureNotice,
        if (proofing.failure case final failure?) Notice(failure.message, tone: Tone.bad),
        if (mustHave && (proofing.isCut || failure?.status == 0)) ..._byPhone(),
      ],
    );
  }

  String _heading(CodeStep step, {required bool mustHave}) => switch (step) {
    CodeStep.start =>
      mustHave ? 'قيمتها عالية، فلا تُسلَّم بلا رمز الزبون' : 'أو رمز الزبون بدل الصورة',
    CodeStep.sent =>
      'اكتب الرمز الذي وصل هاتفه المنتهي بـ${ref.read(proofingProvider(widget.number)).tail}',
    CodeStep.resent => 'أرسلناه ثانية. ما زال لم يصل؟',
    CodeStep.helped => 'المتابعة تتصل به وتقرأ له رمزاً',
    CodeStep.owner => 'وصل رمز إلى صاحب المتجر. اتصل به ليقرأه لك',
  };

  List<Widget> _byPhone() => [
    const Text('المتابعة ترسل الرمز إلى الزبون وتتحقق منه وأنت معها على الهاتف.'),
    if (widget.branchPhone case final phone?) CallButton('اتصل بالفرع', phone),
    AppButton('قالت المتابعة: الرمز صحيح', kind: ButtonKind.plain, onPressed: _proofing.vouched),
    AppButton('لم ينجح شيء، أعيدها', kind: ButtonKind.quiet, onPressed: widget.onGiveUp),
  ];
}

/// في الصف الثابت أسفل الشاشة: خطوة واحدة في كل مرة، من الأسرع إلى الأبعد.
/// تحت المربعات تغطيها لوحة الأرقام
class CodeHelp extends ConsumerWidget {
  const CodeHelp(this.number, {super.key, required this.onGiveUp});
  final String number;
  final VoidCallback onGiveUp;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final proofing = ref.watch(proofingProvider(number));
    final steps = ref.read(proofingProvider(number).notifier);
    final (label, onPressed) = switch (proofing.step) {
      CodeStep.start || CodeStep.sent => ('لم يصل الرمز', steps.sendAgain),
      CodeStep.resent => ('أخبر المتابعة', steps.askHelp),
      CodeStep.helped => ('هاتفه مغلق', steps.askOwner),
      CodeStep.owner => ('أعيدها', onGiveUp),
    };
    return AppButton(
      label,
      kind: proofing.step == CodeStep.owner ? ButtonKind.plain : ButtonKind.brand,
      isBusy: proofing.isBusy,
      onPressed: onPressed,
    );
  }
}
