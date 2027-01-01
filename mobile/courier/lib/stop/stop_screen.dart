import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_header.dart';
import '../day/day_sync.dart';
import '../day/waiting_cards.dart';
import '../day/work_day.dart';
import '../location.dart';
import '../store/phone_store.dart';
import 'back_card.dart';
import 'change_card.dart';
import 'proof_card.dart';
import 'proofing.dart';
import 'record.dart';
import 'stop_ticket.dart';

/// عند باب الزبون: كم يأخذ منه، ومن هو وأين، وزر واحد باسم المبلغ
class StopScreen extends ConsumerStatefulWidget {
  const StopScreen(this.number, {super.key, this.isCurrent = false});
  final String number;

  /// الذي أمامه الآن في الشاشة الأولى، لا الذي فتحه من الدرب
  final bool isCurrent;

  @override
  ConsumerState<StopScreen> createState() => _StopScreenState();
}

class _StopScreenState extends ConsumerState<StopScreen> with Recording {
  /// الشاشة التالية تُفتح تحت إصبعه، فلا تُسجل ضغطة في ثانيتها الأولى
  static const _settle = Duration(seconds: 1);

  bool _isSettled = false;
  late final Timer _settling = Timer(_settle, () => _isSettled = true);

  @override
  void initState() {
    super.initState();
    _settling;
    // يبدأ البحث عن القمر عند الباب، فيكون جاهزاً عندما يسجل
    unawaited(ref.read(locateProvider)(undoTime));
  }

  @override
  void dispose() {
    _settling.cancel();
    super.dispose();
  }

  Future<void> _deliver(WorkStop stop, TakenPhoto? photo) async {
    if (!_isSettled) return;
    await record(stop, CourierResult.deliver, collected: stop.amount, photos: [?photo]);
  }

  /// لا تُحسب محاولة، وتعود الليلة إلى المخزن
  void _giveUp(WorkStop stop) =>
      record(stop, CourierResult.failAttempt, reason: FailureReason.noCode);

  void _open(String path) => context.go('/day/${widget.number}/$path');

  @override
  Widget build(BuildContext context) => OfStop(
    widget.number,
    builder: (context, day, stop) {
      final proofing = ref.watch(proofingProvider(stop.number));
      final missing = proofing.missing(stop.stop.proof.need, stop.stop.proof.code);
      return AppScreen(
        title: day.leftOfAll,
        subtitle: day.soFar,
        isBlue: true,
        onBack: widget.isCurrent ? null : () => context.go('/day/road'),
        actions: [
          CashPeek(day.cash),
          HeaderAction(LucideIcons.listOrdered, 'درب اليوم', () => context.go('/day/road')),
        ],
        // في الهاتف القصير، وباتفاق جديد أمام الزبون، المكان للاسم والمبلغ. العدد باقٍ في العنوان
        below: isShortPhone(context) || stop.back != null
            ? null
            : Trail(done: day.visited, total: day.total),
        onRefresh: ref.read(daySyncProvider.notifier).now,
        footer: stop.isChanged
            ? [ChangeAnswer(stop.stop.changes.first, key: ValueKey(stop.stop.changes.first.id))]
            : stop.mayDeliver
            ? _actions(stop, proofing, missing)
            : const [],
        // المبلغ والحقل أهم من بقية الأزرار ما دام يكتب الرمز
        footerWhileTyping: missing == Missing.code
            ? [CodeHelp(stop.number, onGiveUp: () => _giveUp(stop))]
            : _actions(stop, proofing, missing).take(1).toList(),
        children: [
          if (widget.isCurrent) ...waitingCards(context, ref, day, isFolded: true),
          if (stop.state != StopState.toVisit) _WhyNotOpen(stop),
          // لا يعمل على القديم: الجديد وحده أمامه حتى يجيب
          if (stop.isChanged) ChangeCard(stop) else ..._atDoor(day, stop, proofing, missing),
        ],
      );
    },
  );

  List<Widget> _atDoor(WorkDay day, WorkStop stop, Proofing proofing, Missing missing) {
    final next = widget.isCurrent ? day.nextAfter(stop) : null;
    final hasCode = (proofing.code ?? stop.stop.proof.code) != null;
    return [
      if (stop.back case final back? when stop.mayDeliver) BackCard(stop, back),
      Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          StopTicket(
            stop,
            maxVisits: day.server.maxVisits,
            highValueFrom: day.server.highValueFrom,
            rest: day.restOfOrder(stop),
            order: widget.isCurrent ? day.visited + 1 : null,
            proof: [
              if (proofing.photo case final photo?)
                _Taken(photo, onRetake: ref.read(proofingProvider(stop.number).notifier).take),
              if (stop.stop.proof.need != ProofNeed.none && missing == Missing.nothing && hasCode)
                const Notice('الرمز صحيح', tone: Tone.good),
              if (stop.mayDeliver && missing != Missing.nothing)
                ProofCard(
                  stop.number,
                  missing: missing,
                  branchPhone: day.server.branchPhone,
                  onGiveUp: () => _giveUp(stop),
                ),
            ],
          ),
          if (next != null) NextUnder(next, onOpen: () => context.go('/day/road')),
        ],
      ),
    ];
  }

  List<Widget> _actions(WorkStop stop, Proofing proofing, Missing missing) {
    final amount = stop.amount;
    final wantsPhoto = missing == Missing.codeOrPhoto || missing == Missing.photoToo;
    final steps = ref.read(proofingProvider(stop.number).notifier);
    return [
      if (wantsPhoto)
        AppButton(
          'صوّر التسليم أولاً',
          kind: ButtonKind.gold,
          icon: LucideIcons.camera,
          onPressed: steps.take,
        )
      else if (missing == Missing.code && proofing.step == CodeStep.start)
        AppButton(
          'أرسل الرمز إلى هاتفه',
          kind: ButtonKind.gold,
          icon: LucideIcons.messageSquare,
          isBusy: proofing.isBusy,
          onPressed: steps.send,
        )
      else
        SlideToConfirm(
          amount == 0 ? 'سلّمتها، بلا نقد' : 'استلمت ${formatNumber(amount)}',
          lockedBy: 'اكتب الرمز أولاً',
          onConfirmed: missing == Missing.nothing ? () => _deliver(stop, proofing.photo) : null,
        ),
      Row(
        spacing: 10,
        children: [
          if (stop.state == StopState.toVisit)
            Expanded(
              child: AppButton(
                'لم تُسلَّم',
                kind: ButtonKind.plain,
                onPressed: () => _open('fail'),
              ),
            ),
          Expanded(
            // «شيء مختلف» يعود عندما يصح الرمز. قبله يحتاج من لم يصله إلى من يساعده
            child: missing == Missing.code && proofing.step != CodeStep.start
                ? CodeHelp(stop.number, onGiveUp: () => _giveUp(stop))
                : AppButton(
                    'شيء مختلف',
                    kind: ButtonKind.plain,
                    onPressed: () => _open('different'),
                  ),
          ),
        ],
      ),
    ];
  }
}

/// تنزلق إلى الظهور وحدها: في الهاتف القصير تقع تحت الأزرار، ولا يعرف أن صورته وصلت
class _Taken extends StatefulWidget {
  const _Taken(this.photo, {required this.onRetake});
  final TakenPhoto photo;
  final VoidCallback onRetake;

  @override
  State<_Taken> createState() => _TakenState();
}

class _TakenState extends State<_Taken> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      Scrollable.ensureVisible(
        context,
        alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd,
      );
    });
  }

  @override
  Widget build(BuildContext context) => Row(
    spacing: 14,
    children: [
      PhotoTile(AsyncData(widget.photo.bytes), label: 'صورة التسليم'),
      Expanded(
        child: Text('الصورة جاهزة', style: Texts.strong.copyWith(color: context.palette.good)),
      ),
      AppButton('أعدها', kind: ButtonKind.quiet, isSmall: true, onPressed: widget.onRetake),
    ],
  );
}

/// فتحها من بين ما انتهى أو ينتظر، فيعرف حالها قبل أن يعمل
class _WhyNotOpen extends StatelessWidget {
  const _WhyNotOpen(this.stop);
  final WorkStop stop;

  @override
  Widget build(BuildContext context) {
    final result = stop.resultText;
    return Notice(switch (stop.state) {
      StopState.offered => 'وافق على قائمتك أولاً.',
      StopState.returning => 'لا تُسلَّم. تعود إلى المخزن.',
      StopState.later => 'ليست في قائمة اليوم. ${result ?? ''}',
      _ => 'سجلت عليها: ${result ?? 'لم تُسلَّم'}. إذا عدت إليه وسلّمتها سجّل التسليم.',
    });
  }
}
