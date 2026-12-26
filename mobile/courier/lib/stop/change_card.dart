import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';

/// ما غيّره التاجر أو الزبون، وجوابه عنه: شاهده ويعمل به، أو تعذر ولماذا
class ChangeCard extends StatelessWidget {
  const ChangeCard(this.stop, {super.key});
  final WorkStop stop;

  @override
  Widget build(BuildContext context) => AppCard(
    tone: CardTone.waiting,
    spacing: 14,
    children: [
      for (final change in stop.stop.changes)
        _Change(change, name: stop.name, key: ValueKey(change.id)),
    ],
  );
}

class _Change extends ConsumerStatefulWidget {
  const _Change(this.change, {super.key, required this.name});
  final StopChange change;
  final String name;

  @override
  ConsumerState<_Change> createState() => _ChangeState();
}

class _ChangeState extends ConsumerState<_Change> with Submitting {
  bool _isTrouble = false;

  Future<void> _answer(CourierTrouble? trouble) async {
    final isSent = await submit(
      () => ref.read(apiProvider).post('/changes/${widget.change.id}/answer', {
        'trouble': trouble?.code,
        'note': null,
      }),
    );
    if (isSent && mounted) await ref.read(daySyncProvider.notifier).now();
  }

  String _shown(String value) => switch (widget.change.kind) {
    ChangeKind.date => formatDay(value),
    ChangeKind.amount => formatNumber(int.parse(value)),
    ChangeKind.phone || ChangeKind.phone2 => formatPhone(value),
    _ => value,
  };

  @override
  Widget build(BuildContext context) {
    final StopChange(:kind, :before, :after) = widget.change;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Text(
          kind == ChangeKind.cancel ? 'أُلغيت شحنة ${widget.name}' : 'تغيّر ${kind.label}',
          style: Texts.strong,
        ),
        if (kind != ChangeKind.cancel) Text(widget.name),
        if (before != null)
          Text(
            _shown(before),
            semanticsLabel: 'كان ${_shown(before)}',
            style: Texts.body.copyWith(
              color: context.palette.muted,
              decoration: TextDecoration.lineThrough,
            ),
          ),
        if (after != null) Text(_shown(after), style: Texts.strong),
        ?failureNotice,
        if (_isTrouble) ...[
          const Text('لماذا تعذر؟', style: Texts.strong),
          for (final trouble in CourierTrouble.values)
            if (trouble != CourierTrouble.unknown)
              AppButton(
                trouble.label,
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: () => _answer(trouble),
              ),
        ] else
          Row(
            spacing: 10,
            children: [
              Expanded(
                child: AppButton('شاهدته', isBusy: isBusy, onPressed: () => _answer(null)),
              ),
              Expanded(
                child: AppButton(
                  'تعذر',
                  kind: ButtonKind.plain,
                  onPressed: () => setState(() => _isTrouble = true),
                ),
              ),
            ],
          ),
      ],
    );
  }
}
