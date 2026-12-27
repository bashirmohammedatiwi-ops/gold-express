import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// كلام في محادثة: كلامه أزرق في جهة، وكلامنا في الأخرى، وتحته من ومتى
class Bubble extends StatelessWidget {
  const Bubble(this.text, {super.key, required this.by, required this.isMine});
  final String text;
  final String by;
  final bool isMine;

  static const _corner = Radius.circular(18);

  /// الزاوية عند صاحب الكلام
  static const _tail = Radius.circular(6);

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Align(
      alignment: isMine ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
      child: FractionallySizedBox(
        widthFactor: 0.88,
        child: DecoratedBox(
          decoration: BoxDecoration(
            color: isMine ? palette.brand : palette.wash,
            borderRadius: BorderRadiusDirectional.only(
              topStart: _corner,
              topEnd: _corner,
              bottomStart: isMine ? _tail : _corner,
              bottomEnd: isMine ? _corner : _tail,
            ),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: MergeSemantics(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 2,
                children: [
                  Text(text, style: Texts.body.copyWith(color: isMine ? Palette.onHero : null)),
                  Text(
                    by,
                    style: Texts.small.copyWith(
                      color: isMine ? Palette.onHeroMuted : palette.muted,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// خانة الكتابة أسفل المحادثة: سطر يكبر إلى أربعة، وزر إرساله بجانبه
class MessageBox extends StatelessWidget {
  const MessageBox(
    this.label, {
    super.key,
    required this.text,
    required this.isBusy,
    required this.onSend,
    this.onPhoto,
    this.focus,
    this.error,
  });
  final String label;
  final TextEditingController text;
  final bool isBusy;
  final ValueChanged<String> onSend;

  /// غائب حيث لا تفيد الصورة
  final VoidCallback? onPhoto;
  final FocusNode? focus;
  final String? error;

  /// لوحة المفاتيح تنزل، فيرى الجواب
  void _send(String written) {
    FocusManager.instance.primaryFocus?.unfocus();
    onSend(written);
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    OutlineInputBorder edge(Color color, [double width = 1]) => OutlineInputBorder(
      borderRadius: context.shape.control,
      borderSide: BorderSide(color: color, width: width),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 6,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          spacing: 8,
          children: [
            Expanded(
              child: Semantics(
                label: label,
                child: TextField(
                  controller: text,
                  focusNode: focus,
                  minLines: 1,
                  maxLines: 4,
                  style: Texts.body.copyWith(fontSize: 17),
                  decoration: InputDecoration(
                    // الاسم للقارئ من فوقه، ويبقى بعد أن يكتب
                    hint: ExcludeSemantics(
                      child: Text(
                        label,
                        style: Texts.body.copyWith(fontSize: 17, color: palette.muted),
                      ),
                    ),
                    filled: true,
                    fillColor: palette.panel,
                    hoverColor: Colors.transparent,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15),
                    enabledBorder: edge(error == null ? palette.controlLine : palette.bad),
                    focusedBorder: edge(palette.link, 2),
                  ),
                ),
              ),
            ),
            if (onPhoto != null)
              IconButton(
                tooltip: 'أضف صورة',
                icon: Icon(LucideIcons.camera, color: palette.link),
                style: _style(context, palette.tint),
                onPressed: isBusy ? null : onPhoto,
              ),
            ListenableBuilder(
              listenable: text,
              builder: (context, _) {
                final written = text.text.trim();
                return IconButton(
                  tooltip: 'أرسل',
                  icon: isBusy
                      ? const SizedBox.square(
                          dimension: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.5),
                        )
                      : const Icon(LucideIcons.send),
                  color: Palette.onHero,
                  style: _style(context, palette.brand),
                  onPressed: isBusy || written.isEmpty ? null : () => _send(written),
                );
              },
            ),
          ],
        ),
        if (error case final error?) Text(error, style: Texts.small.copyWith(color: palette.bad)),
      ],
    );
  }

  static ButtonStyle _style(BuildContext context, Color fill) => IconButton.styleFrom(
    backgroundColor: fill,
    disabledBackgroundColor: context.palette.wash,
    disabledForegroundColor: context.palette.muted,
    minimumSize: const Size.square(54),
    shape: RoundedRectangleBorder(borderRadius: context.shape.control),
  );
}

/// آخر ما قيل يبقى ظاهراً بعد كل رد. توضع [end] على آخر المحادثة
mixin ShowsEnd<W extends StatefulWidget> on State<W> {
  final end = GlobalKey();

  void showEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
    final context = end.currentContext;
    if (context != null) Scrollable.ensureVisible(context, alignment: 1);
  });
}
