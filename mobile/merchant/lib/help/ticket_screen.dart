import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../assistant/assistant_data.dart';
import '../assistant/change_card.dart';
import '../session/me.dart';
import 'help_data.dart';
import 'open_sent.dart';
import 'sent_photos.dart';
import 'taking_photos.dart';
import 'talk.dart';
import 'ticket_parts.dart';
import 'ticket_row.dart';

/// طلب واحد كمحادثة: ما قيل فيه، وأين وصل، ورده أسفلها
class TicketScreen extends ConsumerWidget {
  const TicketScreen(this.id, {super.key});
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.usesHelp || now.isActivating) {
      return AppScreen(
        title: 'رسالتك',
        onBack: () => backToHelp(context),
        children: const [Notice('هذه الرسالة غير متاحة في حسابك الحالي.')],
      );
    }
    return _Thread(id, key: ValueKey((now.memberId, id)));
  }
}

class _Thread extends ConsumerStatefulWidget {
  const _Thread(this.id, {super.key});
  final int id;

  @override
  ConsumerState<_Thread> createState() => _TicketScreenState();
}

class _TicketScreenState extends ConsumerState<_Thread> with Submitting, TakingPhotos, ShowsEnd {
  final _text = TextEditingController();
  final _box = FocusNode();

  /// يكتب ما بقي ليُفتح طلب انتهى
  bool _isReopening = false;

  /// ما قاله ولم نعرف هل وصل، وآخر سطر رآه حين كتبه. بهما يعرف السيرفر أن المعاد هو الأول
  ({OwnTicketStep step, Object? note, int? sawLine})? _unanswered;

  @override
  void dispose() {
    _text.dispose();
    _box.dispose();
    super.dispose();
  }

  Future<void> _step(OwnTicketStep step, Json said) async {
    final current = ref.read(ticketProvider(widget.id));
    if (current.hasError || current.value?.steps.contains(step) != true) {
      showToast(context, 'تغيّرت الرسالة. راجعها قبل أن ترسل.');
      return;
    }
    final sawLine = switch (_unanswered) {
      final before? when before.step == step && before.note == said['note'] => before.sawLine,
      _ => current.value?.lines.lastOrNull?.id,
    };
    _unanswered = (step: step, note: said['note'], sawLine: sawLine);
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/tickets/${widget.id}/steps', {
        'step': step.code,
        ...said,
        'sawLine': ?sawLine,
      }),
    );
    if (!mounted) return;
    refreshTickets(ref);
    if (isDone) _arrived();
  }

  void _arrived() {
    setState(() {
      _unanswered = null;
      failure = null;
      _isReopening = false;
      sentPhotos.clear();
    });
    _text.clear();
    showEnd();
  }

  /// ضاع الجواب وظهر كلامه في المحادثة: وصل، فلا يبقى في الخانة ليرسله ثانية
  void _lookForIt(OwnTicket ticket) {
    final said = _unanswered;
    if (said == null || isBusy) return;
    final isThere = ticket.lines.any(
      (line) =>
          line.id > (said.sawLine ?? 0) &&
          line.kind.code == said.step.code &&
          line.note == said.note,
    );
    if (isThere) _arrived();
  }

  Future<void> _rate() async {
    final rating = await showSheet<TicketRating>(
      context,
      title: 'كيف كانت خدمتنا؟',
      child: Builder(
        builder: (context) => TileGrid([
          for (final (rating, icon, tone) in const [
            (TicketRating.good, LucideIcons.smile, Tone.good),
            (TicketRating.bad, LucideIcons.frown, Tone.bad),
          ])
            ChoiceTile(
              rating.label,
              icon: icon,
              tone: tone,
              onTap: () => Navigator.pop(context, rating),
            ),
        ]),
      ),
    );
    if (rating == null || !mounted) return;
    await _step(OwnTicketStep.confirm, {'rating': rating.code, 'note': null});
  }

  Future<void> _addPhoto() async {
    final source = await showSheet<PhotoSource>(
      context,
      title: 'صورة مع ردك',
      child: Builder(
        builder: (context) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            AppButton(
              'صوّر',
              icon: LucideIcons.camera,
              onPressed: () => Navigator.pop(context, PhotoSource.camera),
            ),
            FromLibrary((source) => Navigator.pop(context, source)),
          ],
        ),
      ),
    );
    if (source != null && mounted) await takePhoto(source);
  }

  @override
  Widget build(BuildContext context) {
    final provider = ticketProvider(widget.id);
    ref.listen(provider, (_, next) => next.value == null ? null : _lookForIt(next.value!));
    final found = ref.watch(provider);
    if (found.error case ApiFailure(status: 401 || 403 || 404)) {
      return AppScreen(
        title: 'رسالتك',
        onBack: () => backToHelp(context),
        children: const [Notice('هذه الرسالة غير متاحة في حسابك الحالي.')],
      );
    }
    final ticket = found.value;
    final now = ref.watch(nowProvider);
    return AppScreen(
      title: ticket == null ? 'رسالتك' : inOrderWords(ticket.title),
      subtitle: ticket == null
          ? null
          : aboutText(
              number: ticket.number,
              recipientName: ticket.recipientName,
              payoutId: ticket.payoutId,
            ),
      onBack: () => backToHelp(context),
      actions: [
        if (ticket != null && now.can(MemberPower.exportsDownload))
          DownloadAction('my-ticket', filters: {'id': widget.id}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      footer: ticket == null ? const [] : _footer(ticket),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (ticket) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              _TicketSummary(ticket),
              for (final line in ticket.lines) TalkLine(line),
              if (ticket.photos.isNotEmpty)
                PhotoStrip([for (final photo in ticket.photos) photoPath(photo.id)]),
              if (ticket.lines.any((line) => line.kind == OwnTicketLineKind.assistant))
                _Card(widget.id),
              if (ticket.steps.contains(OwnTicketStep.confirm))
                IsOver(isBusy: isBusy, onYes: _rate, onNo: _box.requestFocus)
              else
                WhereTicket(ticket),
              _Opens(ticket),
              SizedBox(key: end),
            ],
          ),
        ),
      ],
    );
  }

  /// الكتابة أسفل الشاشة ما دام له أن يرد
  List<Widget> _footer(OwnTicket ticket) {
    final mayAnswer = ticket.steps.contains(OwnTicketStep.answer);
    final mayReopen = ticket.steps.contains(OwnTicketStep.reopen);
    if (mayReopen && !_isReopening) {
      return [
        AppButton(
          'لم تُحل؟ افتحه من جديد',
          kind: ButtonKind.plain,
          onPressed: () => setState(() => _isReopening = true),
        ),
      ];
    }
    if (!mayAnswer && !mayReopen) return const [];
    return [
      if (mayAnswer) ...[
        if (sentPhotos.isNotEmpty)
          Align(
            alignment: AlignmentDirectional.centerStart,
            child: SentPhotos(sentPhotos, side: 64, onRemove: removePhoto),
          ),
        ...photoNotices,
        if (hasUnsentPhoto) AppButton('أعد إرسال الصورة', isBusy: isBusy, onPressed: resendPhoto),
      ] else
        ?failureNotice,
      MessageBox(
        mayAnswer ? 'اكتب ردك' : 'ما الذي بقي؟',
        text: _text,
        focus: _box,
        isBusy: isBusy,
        error: errorOf('note') ?? errorOf('photoIds'),
        onPhoto: mayAnswer && sentPhotos.length < mostPhotos ? _addPhoto : null,
        onSend: (text) => mayAnswer
            ? _step(OwnTicketStep.answer, {
                'note': text,
                'photoIds': [...sentPhotos.keys],
              })
            : _step(OwnTicketStep.reopen, {'note': text}),
      ),
    ];
  }
}

/// تغيير جهزه المساعد من هذا الطلب، وينتظر تأكيده
class _Card extends ConsumerWidget {
  const _Card(this.id);
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) =>
      switch (ref.watch(ticketCardProvider(id)).value) {
        final change? when change.state != AssistantChangeState.dropped => ChangeCard(
          change,
          onDone: () => ref.invalidate(ticketCardProvider),
        ),
        _ => const SizedBox.shrink(),
      };
}

/// ما كُتب الطلب عنه، لمن له أن يفتحه
class _Opens extends ConsumerWidget {
  const _Opens(this.ticket);
  final OwnTicket ticket;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final rows = [
      if (ticket.number case final number? when now.can(MemberPower.shipmentsRead))
        LineRow(
          title: 'افتح الطلب',
          note: ticket.recipientName ?? number,
          mark: const DiamondIcon(LucideIcons.package),
          onTap: () => context.push('/orders/$number'),
        ),
      if (ticket.payoutId case final payout? when now.can(MemberPower.moneyUse))
        LineRow(
          title: 'افتح الكشف',
          note: 'كشف $payout',
          mark: const DiamondIcon(LucideIcons.wallet),
          onTap: () => context.push('/money/statements/$payout'),
        ),
    ];
    return rows.isEmpty ? const SizedBox.shrink() : AppCard.rows(rows);
  }
}

class _TicketSummary extends StatelessWidget {
  const _TicketSummary(this.ticket);
  final OwnTicket ticket;

  @override
  Widget build(BuildContext context) {
    final next = switch (ticket.status) {
      TicketStatus.waiting when ticket.steps.contains(OwnTicketStep.answer) =>
        'راجع سؤال الفريق واكتب ردك أسفل المحادثة.',
      TicketStatus.solved when ticket.steps.contains(OwnTicketStep.confirm) =>
        'راجع الجواب ثم أكّد الحل أو اكتب ما بقي.',
      TicketStatus.closed when ticket.steps.contains(OwnTicketStep.reopen) =>
        'بقيت المشكلة؟ اكتب لنا هنا فنفتحها من جديد.',
      TicketStatus.inCase => 'يتابع الفريق تفاصيل القضية هنا.',
      TicketStatus.open => 'تابع الرد في هذه المحادثة.',
      _ => null,
    };
    return AppCard.rows([
      LineRow(
        title: 'رسالة ${ticket.id} · ${ticket.status.label}',
        detail: [
          if (ticket.number != null) 'طلب ${ticket.number}',
          formatMoment(ticket.openedAt),
        ].join(' · '),
        note: next,
        mark: Dot(ticket.status.tone),
      ),
    ]);
  }
}
