import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'contracts.g.dart';
import 'format.dart';
import 'live.dart';
import 'ui/theme.dart';

/// نسخة التدريب تُبنى وحدها: --dart-define=TRAINING=true
const isTraining = bool.fromEnvironment('TRAINING');

final _messagesProvider = FutureProvider.autoDispose<List<TrainingMessage>>((ref) async {
  ref.refreshWhileShown(every: const Duration(seconds: 3));
  final messages = await ref.watch(apiProvider).getList('/training/messages');
  return [for (final message in messages) TrainingMessage.fromJson(message)];
});

/// شريط فوق كل شاشة، حتى لا يُظن التدريب حقيقياً. والضغط عليه يعرض ما كان سيصل الهواتف
class TrainingFrame extends StatefulWidget {
  const TrainingFrame({super.key, required this.child});
  final Widget child;

  @override
  State<TrainingFrame> createState() => _TrainingFrameState();
}

class _TrainingFrameState extends State<TrainingFrame> {
  bool _isOpen = false;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Material(
        color: Palette.gold,
        child: SafeArea(
          bottom: false,
          child: InkWell(
            // المتصفح يسأل أين يقع التركيز قبل أن تُرسم الشاشة تحته، فلا يدخل الشريط في الترتيب
            canRequestFocus: false,
            onTap: () => setState(() => _isOpen = !_isOpen),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const _BarText('تدريب. كل ما هنا وهمي'),
                    _BarText(_isOpen ? 'إخفاء الرسائل' : 'رسائل الهواتف'),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
      if (_isOpen) const _Messages(),
      Expanded(
        // كل شاشة تحجب ما رُسم قبلها عن قارئ الشاشة، والحد هنا يبقي الشريط مقروءاً
        child: Semantics(
          container: true,
          // الشريط أخذ مكان الساعة، فلا تترك الشاشة له مكاناً ثانياً
          child: MediaQuery.removePadding(context: context, removeTop: true, child: widget.child),
        ),
      ),
    ],
  );
}

class _BarText extends StatelessWidget {
  const _BarText(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Texts.small.copyWith(color: Palette.onGold, fontWeight: FontWeight.w600),
  );
}

class _Messages extends ConsumerWidget {
  const _Messages();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final messages = ref.watch(_messagesProvider).value ?? const [];
    return Material(
      color: context.palette.panel,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height / 3),
        child: ListView(
          shrinkWrap: true,
          padding: EdgeInsets.zero,
          children: [
            if (messages.isEmpty) const ListTile(title: Text('لا رسائل بعد', style: Texts.body)),
            for (final TrainingMessage(:to, :text, :at) in messages)
              ListTile(
                title: Text(text, style: Texts.body, maxLines: 6, overflow: TextOverflow.ellipsis),
                subtitle: Text('$to، ${formatMoment(at)}', style: Texts.small),
              ),
          ],
        ),
      ),
    );
  }
}
