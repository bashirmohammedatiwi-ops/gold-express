import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../day/day_sync.dart';

/// كشف واحد كما في السيرفر. العد عند التاجر يحتاج الإنترنت، لأن التاجر يؤكده في لحظته
class CountOf extends AsyncNotifier<Handover> {
  CountOf(this.id);
  final int id;

  @override
  Future<Handover> build() async => Handover.fromJson(await _api.get(_path));

  Api get _api => ref.read(apiProvider);
  String get _path => '/handovers/$id';

  Future<void> refresh() async {
    final before = state.value?.status;
    final now = Handover.fromJson(await _api.get(_path));
    if (!ref.mounted) return;
    state = AsyncData(now);
    if (now.status != before) await _tellTheDay();
  }

  /// اسم من هذه الشحنة له، ليعرف المندوب أنها دخلت
  Future<String> scan(String code) async {
    final before = {...?state.value?.items.map((one) => one.number)};
    final now = await _change('items', {'code': code});
    final added = now.items.where((one) => !before.contains(one.number)).firstOrNull;
    return '${now.count}: ${added?.recipientName ?? added?.number ?? code}';
  }

  Future<void> takeOut(String number) => _change('items/remove', {'code': number});

  Future<void> send() async {
    await _change('send');
    await _tellTheDay();
  }

  /// التاجر بلا تطبيق: اسم من عدّ معه
  Future<void> confirmedBy(String name) async {
    await _change('without-app', {'receiverName': name});
    await _tellTheDay();
  }

  Future<void> callOff() async {
    await _change('call-off', {'note': 'ألغاه المندوب عند التاجر'});
    await _tellTheDay();
  }

  Future<Handover> _change(String step, [Json body = const {}]) async {
    final now = Handover.fromJson(await _api.post('$_path/$step', body));
    if (ref.mounted) state = AsyncData(now);
    return now;
  }

  Future<void> _tellTheDay() async {
    if (ref.mounted) await ref.read(daySyncProvider.notifier).now();
  }
}

final countProvider = AsyncNotifierProvider.autoDispose.family<CountOf, Handover, int>(
  CountOf.new,
  dependencies: [daySyncProvider],
);
