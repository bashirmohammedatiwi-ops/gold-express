import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/stop_rows.dart';
import '../day/work_day.dart';

/// ما غيّره التاجر أو الزبون: القديم مشطوب والجديد تحته. واحد في كل مرة إذا تعددت
class ChangeCard extends StatelessWidget {
  const ChangeCard(this.stop, {super.key, this.children = const []});
  final WorkStop stop;

  /// جوابه، إذا لم يكن في أسفل الشاشة
  final List<Widget> children;

  static IconData _iconOf(ChangeKind kind) => switch (kind) {
    ChangeKind.address => LucideIcons.mapPin,
    ChangeKind.phone || ChangeKind.phone2 => LucideIcons.phone,
    ChangeKind.date => LucideIcons.calendarClock,
    ChangeKind.amount => LucideIcons.banknote,
    ChangeKind.cancel => LucideIcons.circleX,
    _ => LucideIcons.pencil,
  };

  static String _shown(ChangeKind kind, String value) => switch (kind) {
    ChangeKind.date => formatDay(value),
    ChangeKind.amount => formatNumber(int.parse(value)),
    ChangeKind.phone || ChangeKind.phone2 => formatPhone(value),
    _ => value,
  };

  @override
  Widget build(BuildContext context) {
    final StopChange(:kind, :before, :after) = stop.stop.changes.first;
    final palette = context.palette;
    final muted = Texts.body.copyWith(color: palette.muted);
    final others = stop.stop.changes.length - 1;
    return AppCard(
      spacing: 14,
      children: [
        Row(
          spacing: 12,
          children: [
            DiamondIcon(_iconOf(kind), tone: kind == ChangeKind.cancel ? Tone.bad : Tone.warn),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    kind == ChangeKind.cancel ? 'أُلغيت الشحنة' : 'تغيّر ${kind.label}',
                    style: Texts.title,
                  ),
                  Text('${stop.name}، ${moneyText(stop.amount)}', style: muted),
                ],
              ),
            ),
          ],
        ),
        if (before != null || after != null)
          DecoratedBox(
            decoration: BoxDecoration(color: palette.wash, borderRadius: Shape.control),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 8,
                children: [
                  if (before != null)
                    Text(
                      _shown(kind, before),
                      semanticsLabel: 'كان ${_shown(kind, before)}',
                      style: muted.copyWith(decoration: TextDecoration.lineThrough),
                    ),
                  if (after != null)
                    Text(_shown(kind, after), style: Texts.strong.copyWith(fontSize: 19)),
                ],
              ),
            ),
          ),
        if (others > 0)
          Text(others == 1 ? 'وبعده تغيير آخر' : 'وبعده $others تغييرات', style: muted),
        ...children,
      ],
    );
  }
}

Future<void> _answer(WidgetRef ref, int id, CourierTrouble? trouble) =>
    ref.read(apiProvider).post('/changes/$id/answer', {'trouble': trouble?.code, 'note': null});

/// شاهده ويعمل به، أو تعذر عليه ولماذا
class ChangeAnswer extends ConsumerStatefulWidget {
  const ChangeAnswer(this.change, {super.key});
  final StopChange change;

  @override
  ConsumerState<ChangeAnswer> createState() => _ChangeAnswerState();
}

class _ChangeAnswerState extends ConsumerState<ChangeAnswer> with Submitting {
  Future<void> _seen() async {
    final sync = ref.read(daySyncProvider.notifier);
    // يبقى مشغولاً حتى تصل القائمة، وإلا وقعت ضغطته التالية على التغيير نفسه
    await submit(() async {
      await _answer(ref, widget.change.id, null);
      await sync.now();
    });
  }

  Future<void> _cannot() async {
    final sync = ref.read(daySyncProvider.notifier);
    final isSent = await showSheet<bool>(
      context,
      title: 'لماذا تعذر؟',
      child: _Trouble(widget.change.id),
    );
    if (isSent ?? false) await sync.now();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      ?failureNotice,
      AppButton(
        'شاهدته',
        kind: ButtonKind.gold,
        icon: LucideIcons.check,
        isBusy: isBusy,
        onPressed: _seen,
      ),
      AppButton('تعذر عليّ', kind: ButtonKind.plain, onPressed: isBusy ? null : _cannot),
    ],
  );
}

class _Trouble extends ConsumerStatefulWidget {
  const _Trouble(this.changeId);
  final int changeId;

  @override
  ConsumerState<_Trouble> createState() => _TroubleState();
}

class _TroubleState extends ConsumerState<_Trouble> with Submitting {
  CourierTrouble? _chosen;

  Future<void> _send() async {
    final isSent = await submit(() => _answer(ref, widget.changeId, _chosen));
    if (isSent && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      for (final trouble in CourierTrouble.values)
        if (trouble != CourierTrouble.unknown)
          ChoiceRow(
            trouble.label,
            isChosen: trouble == _chosen,
            onTap: () => setState(() => _chosen = trouble),
          ),
      ?failureNotice,
      AppButton('أرسل للمتابعة', isBusy: isBusy, onPressed: _chosen == null ? null : _send),
    ],
  );
}
