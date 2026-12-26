import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../day/day_sync.dart';
import '../session/session.dart';
import '../store/phone_store.dart';

/// كشف واحد كما في السيرفر. العد عند التاجر يحتاج الإنترنت، لأن التاجر يؤكده في لحظته
class CountOf extends AsyncNotifier<Handover> {
  CountOf(this.id);
  final int id;

  /// آخر ما دخل العدد بيده، ليُسأل عن تغليفها وهي أمامه
  String? lastScanned;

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
    if (added == null) return 'قيمتها عالية، فلا تدخل العدد قبل موافقة المدير';
    lastScanned = added.number;
    return '${now.count}: ${added.recipientName ?? added.number}';
  }

  Future<void> takeOut(String number) => _change('items/remove', {'code': number});

  /// تخرج من العدد حتى يجيب التاجر
  Future<void> askPacking(String number, TakenPhoto photo) =>
      _withPhoto('packing', number, photo, const {});

  Future<void> askManager(String number, TakenPhoto photo, String seal) =>
      _withPhoto('value', number, photo, {'seal': seal});

  /// رقم الصورة يصل أولاً، وملفها بعده، فلا يقف عند الباب ينتظر رفعها
  Future<void> _withPhoto(String step, String number, TakenPhoto photo, Json more) async {
    final photoId = const Uuid().v4();
    await _change(step, {'number': number, 'photoId': photoId, ...more});
    if (!ref.mounted) return;
    await ref.read(storeProvider).keepPhoto(ref.read(courierProvider).id, number, photoId, photo);
    await _tellTheDay();
  }

  /// التاجر بلا تطبيق، ووافق أن تُرسل بتغليفها
  Future<void> packingAgreed(String number, String name) =>
      _change('packing/agreed', {'number': number, 'receiverName': name});

  Future<void> leave(String number) => _change('leave', {'number': number});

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
  dependencies: [daySyncProvider, courierProvider],
);
