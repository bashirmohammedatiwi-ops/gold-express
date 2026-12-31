import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import '../reach.dart';
import '../store/kept_lists.dart';
import 'fail_group.dart';
import 'record.dart';
import 'refusal_fee.dart';

/// ما حدث بالضبط، أو يوم موعده. الاختيار وحده لا يسجل
class FailReasonScreen extends ConsumerStatefulWidget {
  const FailReasonScreen(this.number, this.group, {super.key});
  final String number;
  final FailGroup group;

  @override
  ConsumerState<FailReasonScreen> createState() => _FailReasonScreenState();
}

class _FailReasonScreenState extends ConsumerState<FailReasonScreen> with Recording {
  FailChoice? _choice;

  /// تفصيل السبب، أو سبب التأجيل. لا يلزم أي منهما
  CourierReason? _detail;
  int? _feePaid;
  String? _date;

  /// الطلب من عدة طرود: من لم يرد لم يرد على كلها. ومن رفض فقد يرفض واحداً ويأخذ الآخر
  late bool _isWhole = widget.group != FailGroup.refuses;

  void _choose(FailChoice choice) => setState(() {
    if (choice.label == _choice?.label) return;
    _choice = choice;
    _detail = null;
    _feePaid = null;
  });

  /// بقية الطلب التي تصح عليها النتيجة نفسها
  List<WorkStop> _rest(WorkDay day, WorkStop stop) => [
    for (final one in day.restOfOrder(stop))
      if (!one.isChanged && !one.isAsked)
        if (_date == null || _date!.compareTo(one.stop.postponeUntil ?? '') <= 0) one,
  ];

  VoidCallback? _recorder(WorkDay day, WorkStop stop, List<WorkStop> withIt) {
    if (RefusalFee.problemOf(_feePaid, day.feeIfRefused(stop) ?? 0) != null) return null;
    return switch ((_choice, _date)) {
      (final choice?, _) => () => record(
        stop,
        CourierResult.failAttempt,
        reason: choice.reason,
        reasonId: _detail?.id ?? choice.id,
        reasonText: [choice.label, ?_detail?.label].join(': '),
        note: choice.note,
        feePaid: _feePaid,
        withIt: withIt,
      ),
      (_, final date?) => () => record(
        stop,
        CourierResult.postpone,
        postponedTo: date,
        reasonId: _detail?.id,
        reasonText: _detail?.label,
        withIt: withIt,
      ),
      _ => null,
    };
  }

  @override
  Widget build(BuildContext context) {
    final known = ref.watch(reasonsProvider).value ?? const [];
    return OfStop(
      widget.number,
      builder: (context, day, stop) {
        final rest = _rest(day, stop);
        final withIt = _isWhole ? rest : const <WorkStop>[];
        return AppScreen(
          title: widget.group.title,
          subtitle: stop.name,
          onBack: () => context.go('/day/${stop.number}/fail'),
          footer: [
            AppButton(switch (_feePaid) {
              final paid? => 'أخذت ${formatNumber(paid)}، سجّلها',
              null when withIt.isNotEmpty => 'سجّلها كلها، والتالي',
              null => 'سجّلها، والتالي',
            }, onPressed: _recorder(day, stop, withIt)),
          ],
          children: [
            Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 9,
              children: widget.group == FailGroup.date
                  ? _dates(day.server.day, stop.stop.postponeUntil, known)
                  : [for (final choice in widget.group.choices(known)) ..._withDetails(choice)],
            ),
            if (day.feeIfRefused(stop) case final fee? when _choice?.reason.mayPayFee ?? false)
              RefusalFee(
                key: ValueKey(_choice!.label),
                fee: fee,
                paid: _feePaid,
                onPaid: (paid) => setState(() => _feePaid = paid),
              ),
            if (rest.isNotEmpty)
              AppCard.rows([
                YesNoRow(
                  'النتيجة نفسها لبقية طلبه',
                  note: 'معك منه ${countParcels(rest.length)} غيرها',
                  isOn: _isWhole,
                  onChange: (isOn) => setState(() => _isWhole = isOn),
                ),
              ]),
            if (widget.group case FailGroup.noAnswer || FailGroup.address) ...[
              CallButton('اتصل مرة أخيرة', stop.stop.phone),
              if (stop.stop.phone2 case final other?) CallButton('اتصل بالرقم الثاني', other),
            ],
          ],
        );
      },
    );
  }

  List<Widget> _withDetails(FailChoice choice) {
    final isChosen = choice.label == _choice?.label;
    return [
      ChoiceRow(choice.label, isChosen: isChosen, onTap: () => _choose(choice)),
      if (isChosen && choice.details.isNotEmpty) _details('تفصيله (اختياري)', choice.details),
    ];
  }

  /// ضغطة ثانية على المختار تتركه
  Widget _details(String title, List<CourierReason> from) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 4),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 9,
      children: [
        Text(title, style: Texts.body.copyWith(color: context.palette.muted)),
        ChoiceChips(
          options: [for (final one in from) (one.id, one.label)],
          chosen: _detail?.id,
          onChoose: (id) => setState(
            () => _detail = id == _detail?.id ? null : from.firstWhere((one) => one.id == id),
          ),
          wraps: true,
        ),
      ],
    ),
  );

  List<Widget> _dates(String today, String? until, List<CourierReason> known) {
    if (until == null) {
      return const [Notice('انتهت أيام تأجيلها. اختر سبباً آخر، والمتابعة تتفق معه على موعد.')];
    }
    final tomorrow = addDays(today, 1);
    final reasons = [
      for (final one in known)
        if (one.kind == ReasonKind.postpone) one,
    ];
    return [
      for (var date = tomorrow; date.compareTo(until) <= 0; date = addDays(date, 1))
        ChoiceRow(
          date == tomorrow ? 'غداً، ${formatWeekday(date)}' : formatWeekday(date),
          note: [
            if (date != tomorrow) formatDay(date),
            if (date == until) 'آخر موعد مسموح',
          ].join('، '),
          isChosen: date == _date,
          onTap: () => setState(() => _date = date),
        ),
      if (_date != null && reasons.isNotEmpty) _details('سبب التأجيل (اختياري)', reasons),
    ];
  }
}
