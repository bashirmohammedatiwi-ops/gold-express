import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../store/phone_store.dart';

/// من دخل من هذا الهاتف. يُعرف من الهاتف نفسه، فيُفتح التطبيق بلا إنترنت.
/// جلسة انتهت تُعرف من أول طلب يصل السيرفر
class Session extends AsyncNotifier<StaffMe?> {
  @override
  Future<StaffMe?> build() {
    ref.listen(signedOutProvider, (_, _) => _forget());
    return ref.watch(storeProvider).account();
  }

  Future<void> enter({required String phone, required String password}) async {
    await _api.post('/auth/login', {'phone': phone, 'password': password});
    await _readWho();
  }

  Future<void> changePassword({required String current, required String next}) async {
    await _api.post('/auth/password', {'currentPassword': current, 'newPassword': next});
    await _readWho();
  }

  /// وهو ينتظر مديره: هل وافق؟
  Future<SignInStage?> lookAgain() async {
    await _readWho();
    return state.value?.stage;
  }

  Future<void> leave() async {
    await _api.post('/auth/logout');
    await _forget();
  }

  Api get _api => ref.read(apiProvider);

  Future<void> _readWho() async {
    final content = await _api.get('/auth/me');
    final me = StaffMe.fromJson(content);
    if (me.isCourier) await ref.read(storeProvider).keepAccount(me.user.id, content);
    state = AsyncData(me);
  }

  Future<void> _forget() async {
    await ref.read(storeProvider).signOut();
    if (ref.mounted) state = const AsyncData(null);
  }
}

final sessionProvider = AsyncNotifierProvider<Session, StaffMe?>(Session.new);

/// تضعه البوابة لما خلفها
final courierProvider = Provider<StaffMeUser>(
  (_) => throw StateError('courierProvider is only for screens behind the gate'),
  dependencies: const [],
);

extension CourierWork on StaffMe {
  bool get isCourier =>
      stage == SignInStage.ready && user.permissions.contains(Permission.shipmentsCarry);
}
