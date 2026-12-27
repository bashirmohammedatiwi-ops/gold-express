import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../assistant/assistant_data.dart';
import '../assistant/change_card.dart';
import '../session/me.dart';
import 'help_data.dart';
import 'open_sent.dart';
import 'photo_card.dart';
import 'taking_photos.dart';
import 'ticket_row.dart';
import 'writing.dart';

/// طلب واحد: أين وصل، وما قيل فيه، ورده
class TicketScreen extends ConsumerWidget {
  const TicketScreen(this.id, {super.key});
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = ticketProvider(id);
    final found = ref.watch(provider);
    final ticket = found.value;
    final now = ref.watch(nowProvider);
    return AppScreen(
      title: ticket?.title ?? 'طلبك',
      subtitle: ticket == null
          ? null
          : aboutText(
              number: ticket.number,
              recipientName: ticket.recipientName,
              payoutId: ticket.payoutId,
            ),
      onBack: () => backToHelp(context),
      actions: [
        if (now.can(MemberPower.exportsDownload)) DownloadAction('my-ticket', filters: {'id': id}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (ticket) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              _Now(ticket),
              if (ticket.lines.any((line) => line.kind == OwnTicketLineKind.assistant)) _Card(id),
              AppCard.rows([
                for (final line in ticket.lines) _Line(line),
                if (ticket.number case final number? when now.can(MemberPower.shipmentsRead))
                  LineRow(title: 'افتح الشحنة', onTap: () => context.push('/orders/$number')),
                if (ticket.payoutId case final payout? when now.can(MemberPower.moneyUse))
                  LineRow(
                    title: 'افتح الكشف',
                    onTap: () => context.push('/money/statements/$payout'),
                  ),
              ]),
              if (ticket.photos.isNotEmpty)
                AppCard(
                  children: [
                    const Text('الصور', style: Texts.strong),
                    PhotoStrip([for (final photo in ticket.photos) photoPath(photo.id)]),
                  ],
                ),
              _Answers(ticket),
            ],
          ),
        ),
      ],
    );
  }
}

class _Now extends StatelessWidget {
  const _Now(this.ticket);
  final OwnTicket ticket;

  @override
  Widget build(BuildContext context) {
    final OwnTicket(:status, :replyBy, :isReplied) = ticket;
    if (replyBy != null && !isReplied) {
      return AppCard(
        tone: CardTone.good,
        spacing: 4,
        children: [
          const Text('وصلنا طلبك', style: Texts.strong),
          Text('نرد عليك حتى ${formatMoment(replyBy)}.'),
        ],
      );
    }
    return AppCard(
      tone: status == TicketStatus.waiting ? CardTone.waiting : CardTone.plain,
      children: [
        Row(children: [Pill(status.label, tone: status.pill)]),
        if (replyBy != null) Text('النتيجة أو موعدها حتى ${formatMoment(replyBy)}.'),
        if (status == TicketStatus.solved)
          const Text('إذا لم ترد خلال يومين نعتبر الطلب انتهى، ويبقى لك أن تفتحه من جديد.'),
      ],
    );
  }
}

/// تغيير جهزه المساعد من هذا الطلب، وينتظر تأكيده
class _Card extends ConsumerWidget {
  const _Card(this.id);
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      switch (ref.watch(ticketCardProvider(id)).value) {
        final change? when change.state == AssistantChangeState.proposed => ChangeCard(
          change,
          onDone: () => ref.invalidate(ticketCardProvider),
        ),
        _ => const SizedBox.shrink(),
      };
}

class _Line extends StatelessWidget {
  const _Line(this.line);
  final OwnTicketLine line;

  @override
  Widget build(BuildContext context) => LineRow(
    label: line.note == null ? null : line.kind.label,
    title: line.note ?? line.kind.label,
    note: [formatMoment(line.at), ?line.byName].join('، '),
  );
}

/// ما يستطيع فعله بالطلب الآن
class _Answers extends ConsumerStatefulWidget {
  const _Answers(this.ticket);
  final OwnTicket ticket;

  @override
  ConsumerState<_Answers> createState() => _AnswersState();
}

class _AnswersState extends ConsumerState<_Answers> with Submitting {
  List<int> _photos = const [];
  Future<bool> _step(OwnTicketStep step, Json said, String done) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/tickets/${widget.ticket.id}/steps', {
        'step': step.code,
        ...said,
      }),
    );
    if (!mounted) return false;
    refreshTickets(ref);
    if (isDone) showToast(context, done);
    return isDone;
  }

  Future<void> _rate(TicketRating rating) =>
      _step(OwnTicketStep.confirm, {'rating': rating.code, 'note': null}, 'شكراً لك. انتهى الطلب');

  @override
  Widget build(BuildContext context) {
    final steps = widget.ticket.steps;
    if (steps.contains(OwnTicketStep.reopen)) {
      return Disclosure(
        'لم تُحل؟ افتحه من جديد',
        children: [
          Writing(
            label: 'ما الذي بقي؟',
            action: 'افتحه من جديد',
            isBusy: isBusy,
            error: errorOf('note') ?? failure?.message,
            onSend: (text) => _step(OwnTicketStep.reopen, {'note': text}, 'وصلنا، ونرد عليك'),
          ),
        ],
      );
    }
    if (!steps.contains(OwnTicketStep.answer)) return const SizedBox.shrink();
    final answer = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        PhotoCard(
          'صورة، إذا كانت تفيد',
          // بطاقة فارغة بعد كل رد وصل
          key: ValueKey(widget.ticket.photos.length),
          onChanged: (photos) => _photos = photos,
        ),
        Writing(
          label: 'ردك',
          action: 'أرسل ردك',
          isBusy: isBusy,
          error: errorOf('note') ?? errorOf('photoIds') ?? failure?.message,
          onSend: (text) =>
              _step(OwnTicketStep.answer, {'note': text, 'photoIds': _photos}, 'وصلنا ردك'),
        ),
      ],
    );
    if (!steps.contains(OwnTicketStep.confirm)) {
      return widget.ticket.status == TicketStatus.waiting
          ? answer
          : Disclosure('أضف شيئاً إلى طلبك', children: [answer]);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        const Text('انتهت المشكلة؟ كيف كانت خدمتنا؟', style: Texts.strong),
        Row(
          spacing: 14,
          children: [
            for (final (rating, icon) in const [
              (TicketRating.good, LucideIcons.thumbsUp),
              (TicketRating.bad, LucideIcons.thumbsDown),
            ])
              Expanded(
                child: AppButton(
                  rating.label,
                  icon: icon,
                  kind: ButtonKind.plain,
                  isBusy: isBusy,
                  onPressed: () => _rate(rating),
                ),
              ),
          ],
        ),
        Disclosure('لا، بقي شيء', children: [answer]),
      ],
    );
  }
}
