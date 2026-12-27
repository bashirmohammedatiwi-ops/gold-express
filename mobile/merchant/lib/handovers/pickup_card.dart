import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'handover_data.dart';
import 'tasks.dart';

/// طلب المندوب المفتوح. يغيّره صاحبه حتى يخرج المندوب إليه
class AskedPickup extends ConsumerStatefulWidget {
  const AskedPickup(this.pickup, this.times, {super.key});
  final OwnPickup pickup;
  final List<OwnPickupTime> times;

  @override
  ConsumerState<AskedPickup> createState() => _AskedPickupState();
}

class _AskedPickupState extends ConsumerState<AskedPickup> with Submitting {
  String get _path => '/merchant-app/pickups/${widget.pickup.id}';

  Future<void> _change(Future<void> Function(Api api) run, String done) async {
    final isDone = await submit(() => run(ref.read(apiProvider)));
    if (!mounted) return;
    refreshHandovers(ref);
    if (isDone) showToast(context, done);
  }

  Future<void> _move() async {
    final time = await showSheet<OwnPickupTime>(
      context,
      title: 'متى نأخذها؟',
      child: TimeRows(widget.times, onChoose: (time) => Navigator.pop(context, time)),
    );
    if (time == null) return;
    await _change(
      (api) => api.put(_path, {'day': time.day, 'part': time.part.code}),
      'صار ${time.label}',
    );
  }

  @override
  Widget build(BuildContext context) {
    final pickup = widget.pickup;
    final needsCare = pickup.isLate || pickup.missed != null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        Milestone(
          pickupText(pickup),
          stamp: needsCare
              ? const Stamp.of(LucideIcons.clockAlert, tone: Tone.bad)
              : const Stamp.of(LucideIcons.bike, tone: Tone.warn),
          text: switch (pickup) {
            OwnPickup(:final missed?) => 'زارك مندوب ولم يستلم: $missed. نرسله من جديد.',
            OwnPickup(isLate: true) => 'الفرع يتابعه. وتستطيع أن تختار موعداً آخر.',
            _ => 'يعدّها معك ويمسحها، ثم تؤكد العدد من هنا.',
          },
        ),
        ?failureNotice,
        if (pickup.mayChange)
          Row(
            spacing: 10,
            children: [
              Expanded(
                child: AppButton(
                  'غيّر الموعد',
                  icon: LucideIcons.calendarClock,
                  kind: ButtonKind.plain,
                  isBusy: isBusy,
                  onPressed: _move,
                ),
              ),
              Expanded(
                child: AppButton(
                  'ألغِ الطلب',
                  kind: ButtonKind.plain,
                  isBusy: isBusy,
                  onPressed: () =>
                      _change((api) => api.post('$_path/cancel'), 'أُلغي. اطلبه متى أردت'),
                ),
              ),
            ],
          ),
      ],
    );
  }
}

/// المواعيد التي يعرضها السيرفر الآن
class TimeRows extends StatelessWidget {
  const TimeRows(this.times, {super.key, this.chosen, required this.onChoose});
  final List<OwnPickupTime> times;
  final OwnPickupTime? chosen;
  final ValueChanged<OwnPickupTime> onChoose;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 8,
    children: [
      for (final time in times)
        ChoiceRow(time.label, isChosen: time.label == chosen?.label, onTap: () => onChoose(time)),
    ],
  );
}
