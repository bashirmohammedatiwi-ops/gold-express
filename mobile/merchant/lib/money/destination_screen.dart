import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../team/owner_code.dart';
import 'money_data.dart';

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
        title: [
          method == PayoutMethod.atBranch ? 'من ${money.branchName}، نقداً' : 'نرسله إليك نقداً',
          if (receivers.isNotEmpty) 'باسم ${receivers.join('، أو ')}',
        ].join('، '),
        note: switch (waiting) {
          final asked? => 'ينتظر موافقتنا: ${asked.receivers.join('، أو ')}. نتصل بك أولاً',
          null => receivers.isEmpty ? 'سجّل من يستلم، فلا نعطيه لغيره' : null,
        },
        onTap: () =>
            showSheet<void>(context, title: 'كيف تستلم مالك؟', child: _Editor(money.destination)),
      ),
    ]);
  }
}

class _Editor extends ConsumerStatefulWidget {
  const _Editor(this.now);
  final PayoutDestination now;

  @override
  ConsumerState<_Editor> createState() => _EditorState();
}

class _EditorState extends ConsumerState<_Editor> with Submitting {
  late PayoutMethod _method = widget.now.method;
  late final _names = [
    for (final name in widget.now.receivers) TextEditingController(text: name),
    if (widget.now.receivers.isEmpty) TextEditingController(),
  ];

  @override
  void dispose() {
    for (final name in _names) {
      name.dispose();
    }
    super.dispose();
  }

  /// والرسائل مغلقة تتصل به الإدارة وتوافق بنفسها
  bool get _waits => ref.read(codeSourceProvider).value == CodeSource.app;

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
    final said = _waits ? 'وصلنا طلبك. نتصل بك قبل أن نوافق' : 'حُفظت. يخرج المال بعد يوم، لحمايتك';
    Navigator.pop(context);
    showToast(context, said);
  }

  @override
  void initState() {
    super.initState();
    ref.listenManual(codeSourceProvider, (_, _) => setState(() {}));
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      Column(
        children: [
          for (final method in PayoutMethod.values)
            if (method != PayoutMethod.unknown)
              LineRow(
                title: method.label,
                aside: method == _method
                    ? Icon(LucideIcons.check, color: context.palette.good)
                    : const SizedBox.shrink(),
                onTap: () => setState(() => _method = method),
              ),
        ],
      ),
      for (final (index, name) in _names.indexed)
        AppField(
          index == 0 ? 'اسم من يستلم، كما في هويته' : 'أو اسم آخر',
          controller: name,
          onChanged: (_) => setState(() {}),
        ),
      if (_names.length < mostReceivers)
        AppButton(
          'أضف اسماً آخر',
          icon: LucideIcons.plus,
          kind: ButtonKind.quiet,
          onPressed: () => setState(() => _names.add(TextEditingController())),
        ),
      Text(
        _waits
            ? 'لا يخرج مال حتى نتصل بك على رقم عقدك ونوافق.'
            : 'بعد التغيير لا يخرج مال يوماً كاملاً، حتى تنتبه إذا لم تكن أنت.',
      ),
      ?failureNotice,
      AppButton(
        'احفظ',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _receivers.isEmpty ? null : _save,
      ),
    ],
  );
}
