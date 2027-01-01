import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'talk.dart';
import 'ticket_row.dart';

/// كلام له صاحبه، أو خطوة جرت للطلب بلا كلام
class TalkLine extends StatelessWidget {
  const TalkLine(this.line, {super.key});
  final OwnTicketLine line;

  @override
  Widget build(BuildContext context) {
    final OwnTicketLine(:kind, :note, :byName, :at) = line;
    if (note != null) {
      // اسم الكاتب يصل مع كلام فريق التاجر وحده
      return Bubble(
        note,
        by: '${byName ?? kind.label}، ${formatMoment(at)}',
        isMine: byName != null,
      );
    }
    return Text(
      [kind.label, ?byName, formatMoment(at)].join('، '),
      textAlign: TextAlign.center,
      style: Texts.small.copyWith(color: context.palette.muted),
    );
  }
}

/// أين وصل طلبه الآن، ومتى الجواب
class WhereTicket extends StatelessWidget {
  const WhereTicket(this.ticket, {super.key});
  final OwnTicket ticket;

  @override
  Widget build(BuildContext context) {
    final OwnTicket(:status, :replyBy, :isLate, :isReplied) = ticket;
    if (status == TicketStatus.open && replyBy != null && !isReplied) {
      return AppCard.rows([
        LineRow(
          title: 'وصلتنا رسالتك',
          note: 'نرد عليك حتى ${formatMoment(replyBy)}',
          mark: const DiamondIcon(LucideIcons.check, tone: Tone.good),
        ),
      ]);
    }
    return AppCard.rows([
      LineRow(
        title: status.label,
        note: isLate
            ? 'تأخرنا عن الموعد، والإدارة تتابع رسالتك'
            : replyBy == null
            ? null
            : 'النتيجة أو موعدها حتى ${formatMoment(replyBy)}',
        mark: Dot(status.tone),
      ),
    ]);
  }
}

/// أجبناه: ينتهي بتقييمه، أو يكتب ما بقي
class IsOver extends StatelessWidget {
  const IsOver({super.key, required this.isBusy, required this.onYes, required this.onNo});
  final bool isBusy;
  final VoidCallback onYes;
  final VoidCallback onNo;

  @override
  Widget build(BuildContext context) => AppCard(
    children: [
      const Text('انتهت المشكلة؟', style: Texts.strong),
      Text(
        'بلا رد خلال يومين نعتبرها انتهت، وتفتحها متى شئت.',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
      Row(
        spacing: 10,
        children: [
          Expanded(
            child: AppButton('نعم، انتهت', isBusy: isBusy, onPressed: onYes),
          ),
          Expanded(
            child: AppButton('لا، بقي شيء', kind: ButtonKind.plain, onPressed: onNo),
          ),
        ],
      ),
    ],
  );
}
