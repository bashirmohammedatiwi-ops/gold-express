import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// من دخل، وأين يعمل. null يعني أنه لم يدخل
final meProvider = FutureProvider<MemberMe?>((ref) async {
  ref.watch(signedOutProvider);
  final me = await ref.read(apiProvider).whoAmI('/merchant-app/me');
  return me == null ? null : MemberMe.fromJson(me);
});

/// تضعه البوابة لما خلفها، فيختفي معها ولا تقرؤه شاشة بعد الخروج
final nowProvider = Provider<MemberNow>(
  (_) => throw StateError('nowProvider is only for screens behind the gate'),
  dependencies: const [],
);

/// يعرض أو يخفي في الشاشة فقط. المنع الحقيقي في السيرفر
extension Powers on MemberNow {
  bool can(MemberPower power) => job.fixed.contains(power) || powers.contains(power);
}
