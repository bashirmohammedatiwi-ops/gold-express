import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../help/help_data.dart';
import '../help/open_sent.dart';
import 'assistant_data.dart';
import 'chat_message.dart';

/// يكتب طلبه بكلامه: للمساعد إذا كان يعمل، وإلا لموظف. ونصه يبقى إذا انتقل من هذا إلى ذاك
class WriteRequestScreen extends ConsumerStatefulWidget {
  const WriteRequestScreen({super.key, this.number});

  /// الشحنة التي فتحها من ملفها
  final String? number;

  @override
  ConsumerState<WriteRequestScreen> createState() => _WriteRequestScreenState();
}

class _WriteRequestScreenState extends ConsumerState<WriteRequestScreen>
    with Submitting, Reporting {
  final _text = TextEditingController();
  final _end = GlobalKey();

  /// نفسه حتى يصل، فإعادة الإرسال لا تُجاب مرتين
  String _requestId = const Uuid().v4();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _say() async {
    final text = _text.text.trim();
    final isDone = await submit(
      () => ref.read(assistantProvider.notifier).send(_requestId, text, widget.number),
    );
    if (!mounted || !isDone) return;
    _requestId = const Uuid().v4();
    _text.clear();
    refreshTickets(ref);
    _showEnd();
  }

  Future<void> _toEmployee(String text) async {
    final sent = await report(OwnProblem.other, number: widget.number, text: text);
    if (mounted && sent != null) openSent(context, sent);
  }

  /// آخر ما قيل فوق خانة الكتابة، فيُسحب إليها
  void _showEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
    final context = _end.currentContext;
    if (context != null) Scrollable.ensureVisible(context, alignment: 1);
  });

  @override
  Widget build(BuildContext context) {
    ref.listen(assistantProvider, (before, now) {
      if (before?.value == null && now.value != null) _showEnd();
    });
    final found = ref.watch(assistantProvider);
    final isAssisted = found.value?.isReady ?? false;
    return AppScreen(
      title: isAssisted ? 'المساعد' : 'اكتب طلبك',
      subtitle: widget.number,
      startsWithCard: false,
      onBack: () => backToHelp(context),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(assistantProvider),
          builder: (chat) => _chat(chat?.messages ?? const [], isAssisted: isAssisted),
        ),
      ],
    );
  }

  Widget _chat(List<AssistantMessage> messages, {required bool isAssisted}) {
    final isStuck = failure != null;
    final lastWords = messages.where((one) => one.isMine).lastOrNull?.text;
    final open = [
      for (final message in messages)
        for (final change in message.changes)
          if (change.state == AssistantChangeState.proposed) change.id,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        if (!isAssisted)
          const Notice('اكتب ما تريد كما تقوله، ويرد عليك موظف في طلباتك.')
        else if (messages.isEmpty)
          const Notice(
            'اكتب ما تريد تغييره أو تسأل عنه. أجهز التغيير وتؤكده أنت، والمال والشكاوى عند موظف.',
          ),
        for (final message in messages)
          ChatMessage(
            message,
            key: ValueKey(message.id),
            mainCard: open.lastOrNull,
            onDone: () => ref.invalidate(assistantProvider),
          ),
        ListenableBuilder(
          key: _end,
          listenable: _text,
          builder: (context, _) {
            final text = _text.text.trim();
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [
                AppField(
                  'طلبك',
                  controller: _text,
                  lines: 3,
                  hint: isAssisted ? 'مثال: أجّل شحنة أم حسين إلى الغد' : null,
                  error: errorOf('text'),
                ),
                ?failureNotice,
                AppButton(
                  isAssisted ? 'أرسل' : 'أرسل لموظف',
                  isBusy: isBusy,
                  onPressed: text.isEmpty ? null : () => isAssisted ? _say() : _toEmployee(text),
                ),
                if (isAssisted && (isStuck || lastWords != null))
                  AppButton(
                    'أريد موظفاً',
                    kind: isStuck ? ButtonKind.plain : ButtonKind.quiet,
                    onPressed: isBusy
                        ? null
                        : () => _toEmployee(text.isEmpty ? lastWords ?? '' : text),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}
