import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

typedef Flaw = ({ReturnFlaw kind, String? note});

/// يرجع null إذا أُغلقت بلا جواب، وflaw فارغة إذا قال إنها سليمة
Future<({Flaw? flaw})?> askFlaw(BuildContext context, OwnHandoverItem item, Flaw? before) =>
    showSheet<({Flaw? flaw})>(
      context,
      title: item.recipientName ?? item.number,
      child: _FlawChoice(before),
    );

class _FlawChoice extends StatefulWidget {
  const _FlawChoice(this.before);
  final Flaw? before;

  @override
  State<_FlawChoice> createState() => _FlawChoiceState();
}

class _FlawChoiceState extends State<_FlawChoice> {
  late ReturnFlaw? _kind = widget.before?.kind;
  late final _note = TextEditingController(text: widget.before?.note);

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  void _close(Flaw? flaw) => Navigator.pop(context, (flaw: flaw));

  @override
  Widget build(BuildContext context) {
    final kind = _kind;
    final note = _note.text.trim();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows([
          for (final one in ReturnFlaw.values)
            if (one != ReturnFlaw.unknown)
              LineRow(
                title: one.label,
                aside: Icon(
                  one == kind ? LucideIcons.circleCheck : LucideIcons.circle,
                  color: context.palette.link,
                ),
                onTap: () => setState(() => _kind = one),
              ),
        ]),
        AppField('ماذا وجدت؟ (اختياري)', controller: _note, onChanged: (_) => setState(() {})),
        AppButton(
          'سجّل المشكلة',
          onPressed: kind == null
              ? null
              : () => _close((kind: kind, note: note.isEmpty ? null : note)),
        ),
        if (widget.before != null)
          AppButton('هي سليمة', kind: ButtonKind.quiet, onPressed: () => _close(null)),
      ],
    );
  }
}
