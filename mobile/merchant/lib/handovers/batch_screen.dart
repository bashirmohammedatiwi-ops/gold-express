import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import 'handover_data.dart';
import 'pickup_card.dart';
import 'print_labels.dart';

void backFromHandovers(BuildContext context) => context.canPop() ? context.pop() : context.go('/');

/// كل ما جُهز معاً: ملصقاته مرة، ومندوبه مرة
class BatchScreen extends ConsumerStatefulWidget {
  const BatchScreen({super.key, this.storeId});

  /// ما فُتحت الشاشة لأجله. غائب يعني أكثرها شحنات
  final int? storeId;

  @override
  ConsumerState<BatchScreen> createState() => _BatchScreenState();
}

class _BatchScreenState extends ConsumerState<BatchScreen> with Submitting {
  late int? _storeId = widget.storeId;
  OwnPickupTime? _time;

  /// رقم الطلب نفسه إذا انقطع الاتصال وأُعيد، فلا يُسجل طلبان
  String _requestId = const Uuid().v4();

  void _choose(int? storeId) => setState(() {
    _storeId = storeId;
    _time = null;
    failure = null;
  });

  Future<void> _ask(OwnPickupPlace place, OwnPickupTime time) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/pickups', {
        'requestId': _requestId,
        'storeId': place.storeId,
        'day': time.day,
        'part': time.part.code,
        'note': null,
      }),
    );
    if (!mounted) return;
    refreshHandovers(ref);
    if (isDone) setState(() => _requestId = const Uuid().v4());
  }

  @override
  Widget build(BuildContext context) {
    final work = ref.watch(handoverWorkProvider);
    final places = work.value?.places ?? const <OwnPickupPlace>[];
    final place = places.where((one) => one.storeId == _storeId).firstOrNull ?? places.firstOrNull;
    final time = _time;
    return AppScreen(
      title: 'جاهزة للمندوب',
      isBlue: true,
      subtitle: places.length == 1 ? place?.storeName : null,
      onBack: () => backFromHandovers(context),
      onRefresh: () => ref.refresh(handoverWorkProvider.future),
      below: places.length > 1
          ? ChoiceChips(
              options: [
                for (final one in places)
                  (one.storeId, '${one.storeName ?? 'الحساب'} ${formatNumber(one.ready)}'),
              ],
              chosen: place?.storeId,
              onChoose: _choose,
            )
          : null,
      footer: [
        if (place != null && place.pickup == null && place.ready > 0)
          AppButton(
            'اطلب المندوب',
            icon: LucideIcons.bike,
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: time == null ? null : () => _ask(place, time),
          ),
      ],
      children: [
        Loaded(
          work,
          onRetry: () => ref.invalidate(handoverWorkProvider),
          builder: (_) => place == null
              ? const Milestone('لا شحنات جاهزة الآن', stamp: Stamp())
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 14,
                  children: [
                    if (place.pickup case final pickup?) ...[
                      AskedPickup(pickup, place.times, key: ValueKey(pickup.id)),
                      if (place.ready > 0) AppCard(children: [_Ready(place)]),
                    ] else if (place.ready > 0)
                      Ticket(
                        stub: _Times(
                          place.times,
                          chosen: time,
                          onChoose: (time) => setState(() => _time = time),
                        ),
                        children: [_Ready(place)],
                      )
                    else
                      const Milestone('لا شحنات جاهزة الآن', stamp: Stamp()),
                    if (place.ready > 0)
                      AppButton(
                        'عدّها بالكاميرا',
                        icon: LucideIcons.scanBarcode,
                        kind: ButtonKind.plain,
                        onPressed: () => context.push(
                          place.storeId == null
                              ? '/batch/count'
                              : '/batch/count?store=${place.storeId}',
                        ),
                      ),
                  ],
                ),
        ),
        ?failureNotice,
      ],
    );
  }
}

/// كم جُهز، وملصقاته كلها
class _Ready extends StatelessWidget {
  const _Ready(this.place);
  final OwnPickupPlace place;

  @override
  Widget build(BuildContext context) => Row(
    spacing: 12,
    children: [
      Expanded(
        child: MergeSemantics(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                formatNumber(place.ready),
                style: Texts.figure.copyWith(fontSize: 56, height: 1.1),
              ),
              const Text('جاهزة للاستلام', style: Texts.strong),
            ],
          ),
        ),
      ),
      Flexible(child: PrintLabels({'storeId': place.storeId}, key: ValueKey(place.storeId))),
    ],
  );
}

class _Times extends StatelessWidget {
  const _Times(this.times, {required this.chosen, required this.onChoose});
  final List<OwnPickupTime> times;
  final OwnPickupTime? chosen;
  final ValueChanged<OwnPickupTime> onChoose;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 8,
    children: [
      const Text('متى نأخذها؟', style: Texts.strong),
      TimeRows(times, chosen: chosen, onChoose: onChoose),
    ],
  );
}
