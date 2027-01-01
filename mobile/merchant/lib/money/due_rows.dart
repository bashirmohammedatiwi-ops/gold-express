import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../help/writing.dart';
import '../session/me.dart';
import 'money_data.dart';

/// أسطر المال شحنة شحنة، في كشف أو في خانة من الرصيد
class DueRows extends ConsumerWidget {
  const DueRows(this.filter, {super.key, this.mark, this.asksAboutLines = false});
  final DueFilter filter;

  /// أين مال هذه الأسطر
  final Tone? mark;

  /// ضغطة السطر تسأل عن مبلغه، ومنها يُفتح ملف الشحنة. وفي غير الكشف تفتح الملف نفسه
  final bool asksAboutLines;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dues = duesProvider(filter);
    return PagedRows(
      ref.watch(dues),
      emptyText: 'لا طلبات هنا الآن',
      onRetry: () => ref.invalidate(dues),
      onMore: () => ref.read(dues.notifier).more(),
      row: (due) => _DueRow(due, mark: mark, asksFirst: asksAboutLines),
    );
  }
}

class _DueRow extends ConsumerWidget {
  const _DueRow(this.due, {required this.mark, required this.asksFirst});
  final OwnDue due;
  final Tone? mark;
  final bool asksFirst;

  String? get _detail {
    final parts = [
      if (due.kind != DueKind.delivery) inOrderWords(due.note ?? due.kind.label),
      if (due.merchantName case final merchant?) 'من $merchant',
    ];
    return parts.isEmpty ? null : parts.join('، ');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => LineRow(
    title: due.recipientName ?? (due.number.isEmpty ? inOrderWords(due.kind.label) : due.number),
    detail: _detail,
    note: [if (due.number.isNotEmpty) due.number, formatDate(due.at)].join('، '),
    mark: switch (mark) {
      final tone? => Dot(tone),
      null => null,
    },
    aside: Text(
      formatNumber(due.amount),
      textDirection: TextDirection.ltr,
      style: Texts.strong.copyWith(color: due.amount < 0 ? context.palette.bad : null),
    ),
    // المحاسب لا يفتح ملف الشحنة، ففيه هاتف الزبون وعنوانه. فيسأل عن السطر من هنا.
    // وشحنة تاجر من تجار الشريك تُفتح من حساب صاحبها. والقديمة ليست عندنا
    onTap: due.merchantName != null || due.kind == DueKind.opening
        ? null
        : () => _open(context, mayRead: ref.read(nowProvider).can(MemberPower.shipmentsRead)),
  );

  void _open(BuildContext context, {required bool mayRead}) {
    void openFile() => context.push('/orders/${due.number}');
    if (mayRead && !asksFirst) return openFile();
    unawaited(
      askAboutMoney(
        context,
        OwnProblem.wrongLine,
        title: 'مبلغ ${due.recipientName ?? due.number} غير صحيح؟',
        about: 'في الحساب ${formatNumber(due.amount)}',
        number: due.number,
        openFile: mayRead ? openFile : null,
      ),
    );
  }
}
