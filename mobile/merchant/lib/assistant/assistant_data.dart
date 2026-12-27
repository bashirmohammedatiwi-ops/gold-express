import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';

const _path = '/merchant-app/assistant';

/// null ما دام القسم مطفأ، فيكتب التاجر طلبه لموظف في الشاشة نفسها
class AssistantTalk extends AsyncNotifier<AssistantChat?> {
  @override
  Future<AssistantChat?> build() async {
    ref.watch(workplaceProvider);
    try {
      return AssistantChat.fromJson(await ref.read(apiProvider).get(_path));
    } on ApiFailure catch (failure) {
      if (failure.status == 404) return null;
      rethrow;
    }
  }

  Future<void> send(String requestId, String text, String? number) async {
    final body = {'requestId': requestId, 'text': text, 'number': number};
    final answered = await ref.read(apiProvider).post('$_path/messages', body);
    state = AsyncData(AssistantChat.fromJson(answered));
  }
}

final assistantProvider = AsyncNotifierProvider.autoDispose<AssistantTalk, AssistantChat?>(
  AssistantTalk.new,
);

/// بطاقة جهزها المساعد داخل طلب
final ticketCardProvider = FutureProvider.autoDispose.family<AssistantChange?, int>(
  (ref, id) async =>
      OwnTicketCard.fromJson(await ref.read(apiProvider).get('$_path/tickets/$id')).change,
);

/// ما يفعله صاحب البطاقة بها
extension AssistantCards on Api {
  Future<void> confirmCard(String id, {String? code, bool toStaff = false}) =>
      post('$_path/changes/$id/confirm', {'code': ?code, 'toStaff': toStaff});

  Future<void> dropCard(String id) => post('$_path/changes/$id/drop');
}
