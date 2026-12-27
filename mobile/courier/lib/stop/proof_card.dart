import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'proofing.dart';

/// رمز الزبون، وما يفعله إذا لم يصل. الصورة زرها في أسفل الشاشة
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

  /// يُفحص وحده عندما يكتمل
  Future<void> _typed(String text) async {
    if (digitsOf(text).length < codeDigits || isBusy) return;
    final isRight = await submit(() => _proofing.check(digitsOf(text)));
    if (!isRight && mounted && failure?.status != 0) _code.clear();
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
    final isSent = proofing.step != CodeStep.start;
    final mustHave = widget.missing == Missing.code;
    // رسائلنا متوقفة أو انقطع الإنترنت: المتابعة تكمل معه بالهاتف
    final isCut = failure?.status == 0 || failure?.status == 503;
    return AppCard(
      spacing: 14,
      children: [
        Text(
          mustHave ? 'قيمتها عالية، فلا تُسلَّم بلا رمز الزبون' : 'أو رمز الزبون بدل الصورة',
          style: Texts.strong,
        ),
        if (!isSent)
          AppButton(
            'أرسل الرمز إلى هاتفه',
            kind: ButtonKind.plain,
            icon: LucideIcons.messageSquare,
            isBusy: isBusy,
            onPressed: () => submit(_proofing.send),
          )
        else ...[
          AppField(
            'اكتب الرمز الذي وصله',
            controller: _code,
            kind: FieldKind.code,
            digits: codeDigits,
            hint: 'أُرسل إلى الرقم الذي آخره ${proofing.tail}',
            error: errorOf('code'),
            onChanged: _typed,
          ),
          ..._next(proofing.step),
        ],
        ?failureNotice,
        if (mustHave && isCut) ..._byPhone(),
      ],
    );
  }

  /// خطوة واحدة في كل مرة، من الأسرع إلى الأبعد
  List<Widget> _next(CodeStep step) => switch (step) {
    CodeStep.start => const [],
    CodeStep.sent => [_quiet('لم يصل؟ أرسله مرة ثانية', _proofing.send)],
    CodeStep.resent => [_quiet('ما زال لم يصل، أخبر المتابعة', _proofing.askHelp)],
    CodeStep.helped => [
      const Notice('المتابعة تتصل به الآن وتقرأ له رمزاً. اكتبه هنا عندما يقوله لك.'),
      _quiet('هاتفه مغلق، اطلب موافقة التاجر', _proofing.askOwner),
    ],
    CodeStep.owner => [
      const Notice('وصل رمز إلى صاحب حساب المتجر. اتصل به ليقرأه لك.'),
      AppButton('لم ينجح شيء، أعيدها', kind: ButtonKind.quiet, onPressed: widget.onGiveUp),
    ],
  };

  Widget _quiet(String label, Future<void> Function() run) =>
      AppButton(label, kind: ButtonKind.quiet, isBusy: isBusy, onPressed: () => submit(run));

  List<Widget> _byPhone() => [
    const Text('المتابعة ترسل الرمز إلى الزبون وتتحقق منه وأنت معها على الهاتف.'),
    if (widget.branchPhone case final phone?)
      AppButton(
        'اتصل بالفرع',
        kind: ButtonKind.plain,
        icon: LucideIcons.phone,
        onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
      ),
    AppButton('قالت المتابعة: الرمز صحيح', kind: ButtonKind.plain, onPressed: _proofing.vouched),
    AppButton('لم ينجح شيء، أعيدها', kind: ButtonKind.quiet, onPressed: widget.onGiveUp),
  ];
}
