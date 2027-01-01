import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';
import 'phone_store.dart';

/// قراءة لها نسخة في الهاتف. الجديد أولاً، إلا إذا لم يجب السيرفر منذ فُتح التطبيق: من يكتب
/// طلباً في السوق لا ينتظر انقطاعاً نعرفه
extension KeptReads on Ref {
  static const _tryAgainAfter = Duration(seconds: 20);

  Future<T> freshOrKept<T>(Future<T> Function() fresh, Future<T?> Function() kept) async {
    watch(workplaceProvider);
    if (!watch(serverAnsweredProvider)) {
      if (await kept() case final found?) return found;
    }
    try {
      return await fresh();
    } on ApiFailure catch (failure) {
      if (failure.status != 0) rethrow;
      final found = await kept();
      if (found == null || !mounted) rethrow;
      // القديم لا يبقى مكان الجديد بعد رجوع الإنترنت
      final again = Timer(_tryAgainAfter, invalidateSelf);
      onDispose(again.cancel);
      return found;
    }
  }

  Future<List<T>> listOrKept<T>(KeptList list, String path, T Function(Json json) parse) {
    final memberId = watch(workplaceProvider);
    final store = read(phoneStoreProvider);
    return freshOrKept(
      () async {
        final found = await read(apiProvider).getList(path);
        unawaited(store.keep(list, memberId, found));
        return found.map(parse).toList();
      },
      () async {
        List<T> all(Object? json) => [for (final one in json! as List) parse(one as Json)];
        return (await store.read(list, all))?.content;
      },
    );
  }
}
