import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/session.dart';

/// العدد على الجرس. بلا إنترنت يبقى آخر ما وصل
final unreadProvider = FutureProvider.autoDispose<int>((ref) async {
  ref
    ..watch(courierProvider)
    ..refreshWhileShown();
  final result = await ref.read(apiProvider).get('/courier-app/notices/unread');
  return (result['unread'] as num).toInt();
}, dependencies: [courierProvider]);

/// ما أُخبر به، الأحدث أولاً
class Notices extends PagedNotifier<AppNotice> {
  @override
  Future<Paged<AppNotice>> build() {
    ref.watch(courierProvider);
    return super.build();
  }

  @override
  Future<Paged<AppNotice>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/courier-app/notices', {'cursor': ?cursor}),
    AppNotice.fromJson,
  );

  /// andOlder: هو وكل ما قبله. ما وصل أثناء القراءة يبقى جديداً
  Future<void> mark(AppNotice notice, {bool andOlder = false}) async {
    await ref.read(apiProvider).post('/courier-app/notices/read', {
      'id': notice.id,
      'andOlder': andOlder,
    });
    if (!ref.mounted) return;
    ref
      ..invalidate(unreadProvider)
      ..invalidateSelf();
  }
}

final noticesProvider = AsyncNotifierProvider.autoDispose<Notices, Paged<AppNotice>>(
  Notices.new,
  dependencies: [courierProvider, unreadProvider],
);
