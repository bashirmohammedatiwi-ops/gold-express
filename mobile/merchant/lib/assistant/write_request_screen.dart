import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../changes/asking_change.dart';
import '../help/help_data.dart';
import '../help/open_sent.dart';
import '../help/talk.dart';
import '../shipments/shipment_data.dart';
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
    with Submitting, Reporting, ShowsEnd {
  final _text = TextEditingController();
  final _box = FocusNode();

  /// نفسه حتى يصل، فإعادة الإرسال لا تُجاب مرتين
  String _requestId = const Uuid().v4();

  /// طلب موظفاً قبل أن يكتب شيئاً، فما يكتبه بعدها لموظف
  bool _wantsEmployee = false;

  @override
  void dispose() {
    _text.dispose();
    _box.dispose();
    super.dispose();
  }

  Future<void> _say(String text) async {
    final isDone = await submit(
      () => ref.read(assistantProvider.notifier).send(_requestId, text, widget.number),
    );
    if (!mounted || !isDone) return;
    _requestId = const Uuid().v4();
    _text.clear();
    refreshTickets(ref);
    showEnd();
  }

  Future<void> _toEmployee(String text) async {
    final sent = await report(OwnProblem.other, number: widget.number, text: text);
    if (mounted && sent != null) openSent(context, sent);
  }

  /// ما كتبه الآن، أو آخر ما قاله للمساعد
  void _askForEmployee(List<AssistantMessage> messages) {
    final written = _text.text.trim();
    final said = messages.where((one) => one.isMine).lastOrNull?.text ?? '';
    final text = written.isEmpty ? said : written;
    if (text.isNotEmpty) {
      _toEmployee(text).ignore();
    } else {
      setState(() => _wantsEmployee = true);
      _box.requestFocus();
    }
  }

  void _start(String text) {
    _text.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: text.length),
    );
    _box.requestFocus();
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(assistantProvider, (before, now) {
      if (before?.value == null && now.value != null) showEnd();
    });
    final found = ref.watch(assistantProvider);
    final messages = found.value?.messages ?? const <AssistantMessage>[];
    final isAssisted = (found.value?.isReady ?? false) && !_wantsEmployee;
    return AppScreen(
      title: isAssisted ? 'المساعد' : 'اكتب طلبك',
      subtitle: widget.number,
      onBack: () => backToHelp(context),
      actions: [
        if (isAssisted) HeaderWord('أريد موظفاً', isBusy ? null : () => _askForEmployee(messages)),
      ],
      footer: [
        if (found.hasValue) ...[
          ?failureNotice,
          MessageBox(
            isAssisted ? 'اكتب طلبك' : 'اكتب طلبك لموظف',
            text: _text,
            focus: _box,
            isBusy: isBusy,
            error: errorOf('text'),
            onSend: isAssisted ? _say : _toEmployee,
          ),
        ],
      ],
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(assistantProvider),
          builder: (_) => _chat(messages, isAssisted: isAssisted),
        ),
      ],
    );
  }

  Widget _chat(List<AssistantMessage> messages, {required bool isAssisted}) {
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
        else if (messages.isEmpty) ...[
          const Notice(
            'اكتب ما تريد تغييره أو تسأل عنه. أجهز التغيير وتؤكده أنت، والمال والشكاوى عند موظف.',
          ),
          _Starts(widget.number, onChoose: _start),
        ],
        for (final message in messages)
          ChatMessage(
            message,
            key: ValueKey(message.id),
            mainCard: open.lastOrNull,
            onDone: () => ref.invalidate(assistantProvider),
          ),
        SizedBox(key: end),
      ],
    );
  }
}

/// ثلاثة طلبات يبدأ بها من لا يعرف ماذا يكتب. وفي ملف شحنة: ما يقبله حالها فقط
class _Starts extends ConsumerWidget {
  const _Starts(this.number, {required this.onChoose});
  final String? number;
  final ValueChanged<String> onChoose;

  static const _any = ['أين شحنة ', 'أجّل شحنة ', 'غيّر عنوان شحنة '];
  static const _changes = [
    (ChangeKind.date, 'أجّلها إلى غد'),
    (ChangeKind.address, 'غيّر عنوانها إلى '),
    (ChangeKind.phone, 'غيّر هاتف الزبون إلى '),
    (ChangeKind.note, 'قل للمندوب '),
  ];
  static const _most = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final starts = switch (number) {
      null => _any,
      final number => [
        if (ref.watch(shipmentProvider(number)).value case final shipment?)
          for (final (kind, text) in _changes)
            if (shipment.optionOf(kind) != null) text,
      ],
    };
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        for (final text in starts.take(_most))
          AppButton(
            text.endsWith(' ') ? '${text.trim()} …' : text,
            kind: ButtonKind.plain,
            onPressed: () => onChoose(text),
          ),
      ],
    );
  }
}
