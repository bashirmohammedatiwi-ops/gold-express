import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../help/writing.dart';
import '../session/me.dart';
import 'due_rows.dart';
import 'money_data.dart';

/// كشف واحد: كيف صار الصافي، ثم شحناته
class StatementScreen extends ConsumerWidget {
  const StatementScreen(this.id, {super.key});
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final statement = statementProvider(id);
    final DueFilter lines = (payoutId: id, place: null, kind: null);
    final found = ref.watch(statement);
    return AppScreen(
      title: 'كشف $id',
      subtitle: found.value == null
          ? null
          : '${found.value!.status.label}، ${formatMoment(found.value!.paidAt ?? found.value!.at)}',
      onBack: () => context.canPop() ? context.pop() : context.go('/money'),
      actions: [
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-payout', filters: {'id': id}),
      ],
      onRefresh: () {
        ref.invalidate(duesProvider(lines));
        return ref.refresh(statement.future);
      },
      footer: [
        AppButton(
          OwnProblem.payout.label,
          icon: LucideIcons.messageCircle,
          kind: ButtonKind.plain,
          onPressed: () =>
              askAboutMoney(context, OwnProblem.payout, title: 'سؤال عن كشف $id', payoutId: id),
        ),
      ],
      children: [
        Loaded(found, onRetry: () => ref.invalidate(statement), builder: _Sums.new),
        if (found.value case OwnPayout(:final lineCount)) SectionTitle(countParcels(lineCount)),
        DueRows(lines, asksAboutLines: true),
      ],
    );
  }
}

class _Sums extends StatelessWidget {
  const _Sums(this.payout);
  final OwnPayout payout;

  @override
  Widget build(BuildContext context) {
    final OwnPayout(:cash, :fee, :amount, :reason, :askedByName, :receiverName) = payout;
    // تعويض أو أجرة أعدناها، أو سلفة سُددت منه
    final other = amount - (cash - fee);
    return AppCard(
      isRaised: true,
      spacing: 6,
      children: [
        AmountLine('من الزبائن', cash),
        AmountLine('الأجرة', -fee),
        if (other != 0) AmountLine('غيرها', other),
        AmountLine('الصافي', amount, isMain: true),
        if (reason != null) Notice(reason, tone: Tone.bad),
        Text(
          [
            payout.method.label,
            if (askedByName != null) 'طلبه $askedByName',
            if (receiverName != null) 'استلمه $receiverName',
          ].join('، '),
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}
