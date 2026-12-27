import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// من دخل، وأين يعمل. null يعني أنه لم يدخل
final meProvider = FutureProvider<MemberMe?>((ref) async {
  ref.watch(signedOutProvider);
  final me = await ref.read(apiProvider).whoAmI('/merchant-app/me');
  return me == null ? null : MemberMe.fromJson(me);
});

/// من أين يأتي رمز صاحب الحساب: رسالة، أو تطبيق المصادقة ما دامت الرسائل مغلقة
final codeSourceProvider = FutureProvider<CodeSource>(
  (ref) async => CodeFrom.fromJson(await ref.read(apiProvider).get('/merchant-app/auth')).from,
);

/// مكان العمل المختار الآن. ما يُقرأ من السيرفر يتبعه، فلا يبقى شيء من مكان آخر
final workplaceProvider = Provider<int?>(
  (ref) => ref.watch(meProvider.select((me) => me.value?.current?.memberId)),
);

/// تضعه البوابة لما خلفها، فيختفي معها ولا تقرؤه شاشة بعد الخروج
final nowProvider = Provider<MemberNow>(
  (_) => throw StateError('nowProvider is only for screens behind the gate'),
  dependencies: const [],
);

/// يعرض أو يخفي في الشاشة فقط. المنع الحقيقي في السيرفر
extension Powers on MemberNow {
  bool can(MemberPower power) =>
      !(isHeld && job.held.contains(power)) &&
      (job.fixed.contains(power) || powers.contains(power));

  /// صاحب الحساب قبل أن توافق الإدارة على تفعيله
  bool get isActivating => isHeld && job == MemberJob.owner;
}
