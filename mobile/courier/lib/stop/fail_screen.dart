import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import 'record.dart';

/// أربع حالات كبيرة، وداخل كل واحدة ما حدث بالضبط
enum _Group {
  noAnswer('لا يرد أو غير موجود', LucideIcons.phoneMissed, [
    ('لا يرد', FailureReason.noAnswer),
    ('غير موجود', FailureReason.notAvailable),
    ('الهاتف لا يعمل', FailureReason.phoneOff),
    ('رقم خطأ', FailureReason.wrongNumber),
  ]),
  date('يريد موعداً', LucideIcons.calendarClock, []),
  refuses('لا يريدها', LucideIcons.ban, [
    ('رفضها بعد الوصول', FailureReason.refused),
    (_neverOrdered, FailureReason.refused),
    ('لا تناسبه', FailureReason.unsuitableProduct),
  ]),
  problem('فيها مشكلة', LucideIcons.triangleAlert, [
    ('تالفة أو ناقصة', FailureReason.damagedOrMissing),
    ('محتوى خطأ', FailureReason.wrongContent),
    ('العنوان خطأ', FailureReason.addressProblem),
    ('السعر مختلف', FailureReason.priceDifference),
    ('مشكلة مع المندوب', FailureReason.courierProblem),
  ]);

  const _Group(this.title, this.icon, this.reasons);

  /// السبب نفسه في السيرفر، والملاحظة تفرق بينهما للتاجر
  static const _neverOrdered = 'لم يطلبها أصلاً';

  final String title;
  final IconData icon;
  final List<(String, FailureReason)> reasons;
}

class FailScreen extends ConsumerStatefulWidget {
  const FailScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<FailScreen> createState() => _FailScreenState();
}

class _FailScreenState extends ConsumerState<FailScreen> with Recording {
  _Group? _open;

  /// السعر والتلف لا يكفيهما سبب، ولهما شاشتهما
  void _fail(WorkStop stop, String label, FailureReason reason) => switch (reason) {
    FailureReason.priceDifference => context.go('/day/${stop.number}/amount'),
    FailureReason.damagedOrMissing ||
    FailureReason.wrongContent => context.go('/day/${stop.number}/flaw?reason=${reason.code}'),
    _ => record(
      stop,
      CourierResult.failAttempt,
      reason: reason,
      note: label == _Group._neverOrdered ? label : null,
    ),
  };

  @override
  Widget build(BuildContext context) => OfStop(
    widget.number,
    builder: (context, day, stop) => AppScreen(
      title: 'لماذا لم تُسلَّم؟',
      subtitle: stop.name,
      onBack: () => context.go('/day/${stop.number}'),
      children: [
        for (final group in _Group.values)
          _GroupCard(
            group,
            isOpen: group == _open,
            onOpen: () => setState(() => _open = group == _open ? null : group),
            children: group == _Group.date
                ? _dates(day, stop)
                : [
                    for (final (label, reason) in group.reasons)
                      _Choice(label, () => _fail(stop, label, reason)),
                  ],
          ),
        Text(
          'لم تزر العنوان؟ ارجع. الذي لم تصله يظهر وحده في الإقفال.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    ),
  );

  List<Widget> _dates(WorkDay day, WorkStop stop) {
    final until = stop.stop.postponeUntil;
    if (until == null) {
      return const [Text('انتهت أيام تأجيلها. اختر سبباً آخر، والمتابعة تتفق معه على موعد.')];
    }
    return [
      Text(
        'آخر موعد ${formatDay(until)}',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
      for (
        var date = addDays(day.server.day, 1);
        date.compareTo(until) <= 0;
        date = addDays(date, 1)
      )
        _Choice(
          date == addDays(day.server.day, 1) ? 'غداً، ${formatWeekday(date)}' : formatWeekday(date),
          () => record(stop, CourierResult.postpone, postponedTo: date),
        ),
    ];
  }
}

class _Choice extends StatelessWidget {
  const _Choice(this.label, this.onTap);
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => AppButton(label, kind: ButtonKind.plain, onPressed: onTap);
}

class _GroupCard extends StatelessWidget {
  const _GroupCard(
    this.group, {
    required this.isOpen,
    required this.onOpen,
    required this.children,
  });
  final _Group group;
  final bool isOpen;
  final VoidCallback onOpen;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => AppCard(
    padding: EdgeInsets.zero,
    spacing: 0,
    children: [
      Semantics(
        button: true,
        expanded: isOpen,
        child: InkWell(
          onTap: onOpen,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 22),
            child: Row(
              spacing: 14,
              children: [
                Icon(group.icon, size: 28, color: context.palette.link),
                Expanded(child: Text(group.title, style: Texts.title)),
                Icon(isOpen ? LucideIcons.chevronDown : LucideIcons.chevronLeft, size: 22),
              ],
            ),
          ),
        ),
      ),
      if (isOpen)
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: children,
          ),
        ),
    ],
  );
}
