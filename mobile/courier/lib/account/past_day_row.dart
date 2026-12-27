import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// يوم وعمولته. الضغط يفتح ما حدث في نقده
class PastDayRow extends StatefulWidget {
  const PastDayRow(this.day, {super.key});
  final OwnPastDay day;

  @override
  State<PastDayRow> createState() => _PastDayRowState();
}

class _PastDayRowState extends State<PastDayRow> {
  bool _isOpen = false;

  @override
  Widget build(BuildContext context) {
    final OwnPastDay(:day, :delivered, :commission, :closings) = widget.day;
    final short = closings.fold(0, (sum, one) => one.difference < 0 ? sum - one.difference : sum);
    final palette = context.palette;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          expanded: _isOpen,
          child: LineRow(
            title: formatDay(day),
            note: 'سلّمت $delivered',
            mark: Dot(short == 0 ? Tone.good : Tone.bad),
            aside: Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(formatNumber(commission), style: Texts.strong),
                short == 0
                    ? Text('عمولة', style: Texts.small.copyWith(color: palette.muted))
                    : Text(
                        'ناقص ${formatNumber(short)}',
                        style: Texts.small.copyWith(
                          color: palette.bad,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
              ],
            ),
            onTap: () => setState(() => _isOpen = !_isOpen),
          ),
        ),
        if (_isOpen)
          Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [
                if (closings.isEmpty) const Text('لا نقد عُدّ في هذا اليوم.'),
                for (final closing in closings) ...[
                  _Counted(closing),
                  AppButton(
                    'سند العدّ',
                    icon: LucideIcons.download,
                    kind: ButtonKind.quiet,
                    onPressed: () => chooseFormat(context, 'cash-closing', {'id': closing.id}),
                  ),
                ],
              ],
            ),
          ),
      ],
    );
  }
}

class _Counted extends StatelessWidget {
  const _Counted(this.closing);
  final OwnDayClosing closing;

  @override
  Widget build(BuildContext context) {
    final OwnDayClosing(:counted, :difference, :isSettled, :objectedAt, :canObject) = closing;
    final amount = formatNumber(difference.abs());
    if (difference == 0) return Text('سلّمت ${formatNumber(counted)}، وطابق المطلوب.');
    if (difference > 0) return Text('سلّمت ${formatNumber(counted)}، وفيه $amount زائد.');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Text(
          isSettled
              ? 'عدّ المحاسب أقل من المطلوب بـ$amount، وصدر القرار.'
              : 'عدّ المحاسب أقل من المطلوب بـ$amount. لا يُخصم منك شيء قبل القرار.',
        ),
        if (objectedAt != null)
          Text(
            isSettled ? 'قُرئ اعتراضك مع القضية.' : 'وصل اعتراضك. يقرؤه من يقرر قبل أن يقرر.',
            style: Texts.strong,
          ),
        if (canObject)
          AppButton(
            'أعترض',
            kind: ButtonKind.plain,
            onPressed: () => context.go('/account/objection/${closing.id}'),
          ),
      ],
    );
  }
}
