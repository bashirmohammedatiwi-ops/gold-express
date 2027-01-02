import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../team/owner_code.dart';
import 'money_data.dart';
import 'withdrawal.dart';

/// كيف يستلم ماله وباسم من. يغيّرها صاحب الحساب وحده، برمز
class DestinationRow extends ConsumerWidget {
  const DestinationRow({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final money = ref.watch(ownMoneyProvider).value;
    if (money == null) return const SizedBox.shrink();
    final PayoutDestination(:method, :receivers, :waiting) = money.destination;
    return AppCard.rows([
      LineRow(
        label: 'تستلم مالك',
        mark: const DiamondIcon(LucideIcons.handCoins),
        title: [
          payoutWay(method, money.branchName),
          if (receivers.isNotEmpty) 'باسم ${receivers.join('، أو ')}',
        ].join('، '),
        note: switch (waiting) {
          final asked? => 'ينتظر موافقتنا: ${asked.receivers.join('، أو ')}. نتصل بك أولاً',
          null => receivers.isEmpty ? 'سجّل من يستلم، فلا نعطيه لغيره' : null,
        },
        onTap: () => context.go('/account/rules/receivers'),
      ),
    ]);
  }
}

/// يكتب من يستلم ماله وكيف. والرسائل مغلقة تتصل به الإدارة وتوافق بنفسها
class DestinationScreen extends ConsumerWidget {
  const DestinationScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final found = ref.watch(ownMoneyProvider);
    if (found.value case final money?) return _Editor(money);
    return AppScreen(
      title: _title,
      onBack: () => _leave(context),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(ownMoneyProvider),
          builder: (_) => const SizedBox.shrink(),
        ),
      ],
    );
  }
}

const _title = 'كيف تستلم مالك؟';

void _leave(BuildContext context) => context.go('/account/rules');

class _Editor extends ConsumerStatefulWidget {
  const _Editor(this.money);
  final OwnMoney money;

  @override
  ConsumerState<_Editor> createState() => _EditorState();
}

class _EditorState extends ConsumerState<_Editor> with Submitting {
  PayoutDestination get _now => widget.money.destination;
  late PayoutMethod _method = _now.method;
  late final _names = [
    for (final name in _now.receivers) TextEditingController(text: name),
    if (_now.receivers.isEmpty) TextEditingController(),
  ];

  @override
  void dispose() {
    for (final name in _names) {
      name.dispose();
    }
    super.dispose();
  }

  List<String> get _receivers => [
    for (final name in _names)
      if (name.text.trim().isNotEmpty) name.text.trim(),
  ];

  Future<void> _save() async {
    var isSaved = false;
    await submit(() async {
      isSaved = await confirmWithCode(
        context,
        ref,
        why: 'سيتغير من يستلم مالك',
        save: (code) => ref.read(apiProvider).put('/merchant-app/payout-destination', {
          'method': _method.code,
          'receivers': _receivers,
          'code': code,
        }),
      );
    });
    if (!mounted || !isSaved) return;
    refreshMoney(ref);
    _leave(context);
  }

  @override
  Widget build(BuildContext context) {
    final from = ref.watch(codeSourceProvider).value;
    final isCalled = from == CodeSource.app || from == CodeSource.password;
    return AppScreen(
      title: _title,
      onBack: () => _leave(context),
      footer: [AppButton('احفظ', isBusy: isBusy, onPressed: _receivers.isEmpty ? null : _save)],
      children: [
        ?failureNotice,
        for (final method in payoutMethods)
          ChoiceRow(
            payoutWay(method, widget.money.branchName),
            isChosen: method == _method,
            onTap: () => setState(() => _method = method),
          ),
        const SectionTitle('من يستلمه؟'),
        for (final (index, name) in _names.indexed)
          AppField(
            index == 0 ? 'الاسم كما في الهوية' : 'أو اسم آخر',
            controller: name,
            onChanged: (_) => setState(() {}),
          ),
        if (_names.length < mostReceivers)
          AppButton(
            'أضف اسماً آخر',
            icon: LucideIcons.plus,
            kind: ButtonKind.plain,
            onPressed: () => setState(() => _names.add(TextEditingController())),
          ),
        Notice(
          isCalled ? 'لا يخرج مال حتى نتصل بك على رقم عقدك ونوافق.' : 'نطلب رمزاً أولاً. وبعد التغيير لا يخرج مال يوماً كاملاً، حتى تنتبه إذا لم تكن أنت.',
          tone: Tone.warn,
        ),
      ],
    );
  }
}
