import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../day/day_sync.dart';
import '../session/session.dart';
import '../store/phone_store.dart';

extension AsideState on PickupCheck {
  /// رفضها المدير، فلا شيء يُنتظر منها
  bool get isOpen => answer != PickupCheckAnswer.refused;

  /// عند التاجر أو المدير الآن
  bool get isAsked => answer == null && !needsPhoto;

  String get name => recipientName ?? number;
}

/// كشف واحد كما في السيرفر. العد عند التاجر يحتاج الإنترنت، لأن التاجر يؤكده في لحظته
class CountOf extends AsyncNotifier<Handover> {
  CountOf(this.id);
  final int id;

  /// آخر ما دخل العدد بيده، ليُسأل عن تغليفها وهي أمامه
  String? lastScanned;

  /// صور التغليف التي أخذها الآن، بأرقام شحناتها
  final packingPhotos = <String, TakenPhoto>{};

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

  /// التي دخلت العدد. null: قيمتها عالية، فوقفت خارجه
  Future<HandoverItem?> scan(String code) async {
    final before = {...?state.value?.items.map((one) => one.number)};
    final now = await _change('items', {'code': code});
    final added = now.items.where((one) => !before.contains(one.number)).firstOrNull;
    lastScanned = added?.number ?? lastScanned;
    return added;
  }

  Future<void> takeOut(String number) => _change('items/remove', {'code': number});

  /// تخرج من العدد حتى يجيب التاجر
  Future<void> askPacking(String number, TakenPhoto photo) async {
    packingPhotos[number] = photo;
    await _withPhoto('packing', number, photo, const {});
  }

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
