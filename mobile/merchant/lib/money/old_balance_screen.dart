import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'money_data.dart';
import 'objection_sheet.dart';
import 'old_balance_data.dart';
import 'old_request_card.dart';

/// كشفه من النظام القديم: يوافق عليه، أو يضغط السطر الخطأ ويكتب الصحيح
class OldBalanceScreen extends ConsumerStatefulWidget {
  const OldBalanceScreen({super.key});

  @override
  ConsumerState<OldBalanceScreen> createState() => _OldBalanceScreenState();
}

class _OldBalanceScreenState extends ConsumerState<OldBalanceScreen> with Submitting {
  /// ما كتبه ولم يرسله. تُرسل كلها معاً، فتكون قضية واحدة
  final _written = <Objection>[];

  Objection? _about(int dueId) => _written.where((one) => one.dueId == dueId).firstOrNull;

  /// خطأ السيرفر عن سطر بعينه لا حقل له هنا
  String? get _problem => failure?.fields.values.firstOrNull ?? failure?.message;

  void _takeBack(Objection one) => setState(() => _written.remove(one));

  Future<void> _write({OwnDue? due}) async {
    final one = await askForObjection(context, due: due, label: due == null ? null : _nameOf(due));
    if (one == null || !mounted) return;
    setState(() {
      failure = null;
      _written.add(one);
    });
  }

  Future<void> _answer(Json body, String done) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/opening/answer', body),
    );
    if (!mounted || !isDone) return;
    setState(_written.clear);
    refreshOldBalance(ref);
    showToast(context, done);
  }

  Widget? _next(OwnOpening statement) {
    if (_written.isNotEmpty) {
      return AppButton(
        _written.length == 1 ? 'أرسل اعتراضك' : 'أرسل اعتراضاتك (${_written.length})',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: () => _answer({
          'answer': OpeningAnswer.objected.code,
          'objections': [for (final one in _written) one.body],
        }, 'وصل اعتراضك، ونراجعه'),
      );
    }
    if (statement.answer != null) return null;
    return AppButton(
      statement.now < 0
          ? 'أوافق، وعليّ ${formatNumber(statement.now.abs())}'
          : 'أوافق على ${formatNumber(statement.now)}',
      kind: ButtonKind.gold,
      isBusy: isBusy,
      onPressed: () => _answer({'answer': OpeningAnswer.agreed.code}, 'سجّلنا موافقتك'),
    );
  }

  @override
  Widget build(BuildContext context) {
    final found = ref.watch(oldBalanceProvider);
    final statement = found.value?.statement;
    return AppScreen(
      title: 'رصيدك من النظام القديم',
      subtitle: statement == null
          ? null
          : 'نُقل من ${statement.branchName}، ${formatDate(statement.openedAt)}',
      below: statement == null ? null : _Balance(statement),
      onBack: () => context.go('/money'),
      actions: [
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-money', filters: {'kind': DueKind.opening.code}),
      ],
      onRefresh: () {
        ref.invalidate(duesProvider(oldLines));
        return ref.refresh(oldBalanceProvider.future);
      },
      footer: [if (statement != null) ?_next(statement)],
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(oldBalanceProvider),
          builder: (page) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              for (final (index, one) in page.requests.indexed)
                OldRequestCard(
                  one,
                  key: ValueKey(one.id),
                  balance: page.statement?.now ?? 0,
                  // زر أسفل الشاشة هو الذهبي إن وُجد
                  isFirst: index == 0 && (statement == null || _next(statement) == null),
                ),
              if (page.statement case final statement?) ..._aboutStatement(statement),
              if (page.statement == null && page.requests.isEmpty)
                const AppCard(children: [Text('لا رصيد لك من النظام القديم')]),
            ],
          ),
        ),
      ],
    );
  }

  List<Widget> _aboutStatement(OwnOpening statement) {
    // السطر يُعترض عليه مرة واحدة
    final objected = {for (final one in statement.objections) one.dueId};
    final isOpen = DateTime.now().isBefore(DateTime.parse(statement.objectUntil));
    return [
      Notice(_stateOf(statement, isOpen: isOpen)),
      if (_problem case final problem?) Notice(problem, tone: Tone.bad),
      if (statement.objections.isNotEmpty)
        AppCard.rows([for (final one in statement.objections) _SentObjection(one)]),
      PagedRows(
        ref.watch(duesProvider(oldLines)),
        emptyText: 'لا أسطر في كشفك',
        onRetry: () => ref.invalidate(duesProvider(oldLines)),
        onMore: () => ref.read(duesProvider(oldLines).notifier).more(),
        row: (due) {
          final written = _about(due.id);
          return _OldLine(
            due,
            written: written,
            onTap: switch (written) {
              final one? => () => _takeBack(one),
              null => isOpen && !objected.contains(due.id) ? () => _write(due: due) : null,
            },
          );
        },
      ),
      if (isOpen)
        AppCard.rows([
          for (final one in _written.where((one) => one.dueId == null))
            LineRow(
              title: one.oldNumber!,
              detail: 'ليست في كشفك، وتقول إن لك ${formatNumber(one.said)}. $_undoHint',
              aside: const Pill('لم يُرسل', tone: PillTone.waiting),
              onTap: () => _takeBack(one),
            ),
          LineRow(title: 'لي شحنة ليست هنا', onTap: _write),
        ]),
    ];
  }
}

const _undoHint = 'اضغط لتلغيه';

String _stateOf(OwnOpening statement, {required bool isOpen}) => switch (statement) {
  OwnOpening(answer: null) when isOpen =>
    'راجع الأسطر. إذا كانت صحيحة وافق عليها، وإذا وجدت خطأ اضغط السطر واكتب الصحيح.',
  OwnOpening(answer: null) => 'انتهت مدة الاعتراض. وافق على الكشف ليُدفع لك، أو افتح طلب مساعدة.',
  OwnOpening(isConfirmed: false) => 'وصل جوابك. نتصل بك لنتأكد من الرصيد، ثم يُدفع لك.',
  OwnOpening(answer: OpeningAnswer.objected, :final objections)
      when objections.every((one) => one.accepted != null) =>
    'راجعنا اعتراضك، وما قبلناه منه دخل رصيدك.',
  OwnOpening(answer: OpeningAnswer.objected) =>
    'وصل اعتراضك. ما لا خلاف عليه يُدفع لك الآن، والباقي بعد أن نراجعه.',
  _ => 'وافق ${statement.answeredByName} على الكشف، وصار رصيدك جاهزاً للدفع.',
};

String _nameOf(OwnDue due) => due.number.isEmpty ? due.note ?? due.kind.label : due.number;

String _side(int balance) => balance < 0 ? 'عليك' : 'لك';

class _Balance extends StatelessWidget {
  const _Balance(this.statement);
  final OwnOpening statement;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(_side(statement.now), style: Texts.body.copyWith(color: Palette.onHeroMuted)),
        FittedBox(
          child: Text(
            formatNumber(statement.now.abs()),
            style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
          ),
        ),
        if (statement.correctedBy != 0)
          Text(
            'كان يوم النقل ${_side(statement.balance)} ${formatNumber(statement.balance.abs())}، وصُحح بعده',
            style: Texts.body.copyWith(color: Palette.onHeroMuted),
          ),
      ],
    ),
  );
}

class _OldLine extends StatelessWidget {
  const _OldLine(this.due, {required this.written, required this.onTap});
  final OwnDue due;
  final Objection? written;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => LineRow(
    title: _nameOf(due),
    detail: switch (written?.said) {
      final said? => 'تقول إن الصحيح ${formatNumber(said.abs())}، ولم يُرسل بعد. $_undoHint',
      null => null,
    },
    note: formatDate(due.at),
    aside: Text(
      formatNumber(due.amount),
      textDirection: TextDirection.ltr,
      style: Texts.strong.copyWith(color: due.amount < 0 ? context.palette.bad : null),
    ),
    onTap: onTap,
  );
}

class _SentObjection extends StatelessWidget {
  const _SentObjection(this.objection);
  final OwnObjection objection;

  @override
  Widget build(BuildContext context) {
    final OwnObjection(:label, :written, :said, :accepted) = objection;
    final before = written == null
        ? 'لم تكن في كشفك'
        : 'كان في الكشف ${formatNumber(written.abs())}';
    return LineRow(
      title: label,
      detail: '$before، وقلت ${formatNumber(said.abs())}',
      aside: switch (accepted) {
        null => const Pill('نراجعه', tone: PillTone.moving),
        0 => const Pill('لم يُقبل'),
        final change => Pill(
          'صار ${formatNumber(((written ?? 0) + change).abs())}',
          tone: PillTone.good,
        ),
      },
    );
  }
}
