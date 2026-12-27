import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// أين صار العدد: ختم وسطر كبير وما يعنيه
class CountStamp extends StatelessWidget {
  const CountStamp({super.key, required this.title, required this.text}) : _isWaiting = false;
  const CountStamp.waiting({super.key, required this.title, required this.text})
    : _isWaiting = true;
  final String title;
  final String text;
  final bool _isWaiting;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      spacing: 8,
      children: [
        _isWaiting ? const Stamp.waiting() : const Stamp(),
        Text(
          title,
          textAlign: TextAlign.center,
          style: Texts.title.copyWith(fontSize: 26, color: Palette.onHero),
        ),
        Text(
          text,
          textAlign: TextAlign.center,
          style: Texts.body.copyWith(color: Palette.onHeroMuted),
        ),
      ],
    ),
  );
}

/// أكد الطرف الآخر، فانتقلت العهدة
class ConfirmedCount extends StatelessWidget {
  const ConfirmedCount(this.count, {super.key});
  final Handover count;

  @override
  Widget build(BuildContext context) {
    final Handover(:kind, :notReceived, :endedAt) = count;
    final by = count.confirmedByName ?? 'التاجر';
    final at = formatMoment(endedAt!);
    if (kind == HandoverKind.pickup) {
      return CountStamp(
        title: '${count.count} صارت بعهدتك',
        text: 'أكدها $by، $at. سلّمها لموظف المخزن عندما تصل الفرع.',
      );
    }
    return CountStamp(
      title: 'استلمها $by',
      text: notReceived > 0
          ? 'قال إنه لم يستلم $notReceived منها. تبقى بعهدتك، وفُتحت قضيتها.'
          : 'لم تعد بعهدتك منذ $at.',
    );
  }
}

class ScannedItems extends StatelessWidget {
  const ScannedItems(this.items, {super.key, this.onTakeOut});
  final List<HandoverItem> items;
  final ValueChanged<String>? onTakeOut;

  @override
  Widget build(BuildContext context) =>
      Disclosure('ما مسحته (${items.length})', children: [ItemRows(items, onTakeOut: onTakeOut)]);
}

class ItemRows extends StatelessWidget {
  const ItemRows(this.items, {super.key, this.onTakeOut});
  final List<HandoverItem> items;

  /// مسحها بالخطأ
  final ValueChanged<String>? onTakeOut;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final item in items)
      LineRow(
        title: item.recipientName ?? item.number,
        note: [?item.areaName, item.number].join('، '),
        aside: switch (onTakeOut) {
          final takeOut? => AppButton(
            'أخرجها',
            kind: ButtonKind.quiet,
            isSmall: true,
            onPressed: () => takeOut(item.number),
          ),
          null => switch (item.codAmount) {
            final amount? => Text(formatNumber(amount), style: Texts.strong),
            null => null,
          },
        },
      ),
  ]);
}

class ReceiverName extends StatefulWidget {
  const ReceiverName({super.key, required this.label, required this.agreed});
  final String label;

  /// ما وافق عليه، بلسانه
  final String agreed;

  @override
  State<ReceiverName> createState() => _ReceiverNameState();
}

class _ReceiverNameState extends State<ReceiverName> {
  static const _shortest = 3;
  final _name = TextEditingController();

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      const Text('يُكتب اسمه في الكشف، ويراه صاحب المتجر.'),
      AppField(widget.label, controller: _name, autofocus: true, onChanged: (_) => setState(() {})),
      AppButton(
        widget.agreed,
        onPressed: _name.text.trim().length < _shortest
            ? null
            : () => Navigator.pop(context, _name.text.trim()),
      ),
    ],
  );
}
