import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/session.dart';

/// كشوفه، الأحدث أولاً. query رقم الكشف أو رقم شحنة فيه
class Manifests extends PagedNotifier<Manifest> {
  Manifests(this.query);
  final String query;

  @override
  Future<Paged<Manifest>> build() {
    ref.watch(courierProvider);
    return super.build();
  }

  @override
  Future<Paged<Manifest>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/courier-app/manifests', {
      'cursor': ?cursor,
      if (query.isNotEmpty) 'q': query,
    }),
    Manifest.fromJson,
  );
}

final manifestsProvider = AsyncNotifierProvider.autoDispose
    .family<Manifests, Paged<Manifest>, String>(Manifests.new, dependencies: [courierProvider]);

final manifestProvider = FutureProvider.autoDispose.family<OwnManifestFile, int>((ref, id) async {
  ref.watch(courierProvider);
  return OwnManifestFile.fromJson(await ref.read(apiProvider).get('/courier-app/manifests/$id'));
}, dependencies: [courierProvider]);

/// كيف انتهت كلها بسطر واحد، وما بقي معه أولاً
String endingOf({
  required int left,
  required int delivered,
  required int returned,
  required int gone,
}) => [
  if (left > 0) 'معك $left',
  'سُلّمت $delivered',
  if (returned > 0) 'رجعت $returned',
  if (gone > 0) 'نُقلت أو فُقدت $gone',
].join('، ');
