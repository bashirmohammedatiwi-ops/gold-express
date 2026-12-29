import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';

/// لكل عضوية عدّادها، حتى إذا كان الشخص نفسه يعمل عند تاجرين.
final unreadProvider = FutureProvider.autoDispose.family<int, int>((ref, memberId) async {
  if (ref.watch(workplaceProvider) != memberId) return 0;
  ref.refreshWhileShown();
  final result = await ref.read(apiProvider).get('/merchant-app/notices/unread');
  return (result['unread'] as num).toInt();
});

final inboxProvider = AsyncNotifierProvider.autoDispose.family<Inbox, NoticeList, int>(Inbox.new);

class Inbox extends AsyncNotifier<NoticeList> {
  Inbox(this.memberId);
  final int memberId;

  @override
  Future<NoticeList> build() async {
    if (ref.watch(workplaceProvider) != memberId) {
      return const NoticeList(items: [], nextCursor: null, unread: 0);
    }
    return _load(null);
  }

  Future<NoticeList> _load(int? cursor) async => NoticeList.fromJson(
    await ref.read(apiProvider).get('/merchant-app/notices', {'cursor': cursor}),
  );

  bool get _current => ref.mounted && ref.read(workplaceProvider) == memberId;

  Future<void> more() async {
    final before = state.value;
    if (!_current || before == null || before.nextCursor == null) return;
    final next = await _load(before.nextCursor);
    if (!_current || state.value != before) return;
    state = AsyncData(
      NoticeList(
        items: [...before.items, ...next.items],
        nextCursor: next.nextCursor,
        unread: next.unread,
      ),
    );
  }

  /// الأحدث عند الضغط هو الحد الأعلى. لا نقرأ تنبيهاً وصل أثناء الإرسال.
  Future<void> mark(int id, {required bool andOlder}) async {
    if (!_current) return;
    final result = await ref.read(apiProvider).post('/merchant-app/notices/read', {
      'id': id,
      'andOlder': andOlder,
    });
    if (!_current) return;
    ref.invalidate(unreadProvider(memberId));
    final page = state.value;
    if (page == null) return;
    state = AsyncData(
      NoticeList(
        unread: (result['unread'] as num).toInt(),
        nextCursor: page.nextCursor,
        items: [
          for (final notice in page.items)
            if (notice.id == id || (andOlder && notice.id < id))
              AppNotice(
                id: notice.id,
                at: notice.at,
                title: notice.title,
                text: notice.text,
                isRead: true,
                opens: notice.opens,
              )
            else
              notice,
        ],
      ),
    );
  }
}
