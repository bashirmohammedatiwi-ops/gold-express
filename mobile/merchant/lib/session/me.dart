import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../store/phone_store.dart';

/// السؤال الأول منذ فُتح التطبيق: من هنا؟
enum FirstAnswer { asking, none, came }

class FirstAnswerKept extends Notifier<FirstAnswer> {
  @override
  FirstAnswer build() => FirstAnswer.asking;
  void came() => state = FirstAnswer.came;

  /// «لا إنترنت» تُقال بعد محاولة فاشلة أو انتظار، لا في كل مرة يُفتح فيها التطبيق
  void late() => state = state == FirstAnswer.came ? state : FirstAnswer.none;
}

final firstAnswerProvider = NotifierProvider<FirstAnswerKept, FirstAnswer>(FirstAnswerKept.new);

/// قبل جواب السيرفر يُعرض آخر ما نعرفه من الهاتف
final serverAnsweredProvider = Provider<bool>(
  (ref) => ref.watch(firstAnswerProvider) == FirstAnswer.came,
);

/// من دخل، وأين يعمل. null يعني أنه لم يدخل. يُفتح من الهاتف ثم نسأل السيرفر حتى يجيب
class Me extends AsyncNotifier<MemberMe?> {
  static const _askAgainAfter = Duration(seconds: 20);
  static const _isLateAfter = Duration(seconds: 4);
  Timer? _asksAgain;
  Future<void>? _asking;

  @override
  Future<MemberMe?> build() async {
    ref.listen(signedOutProvider, (_, _) => again());
    if (ref.read(serverAnsweredProvider)) return _ask();
    final kept = await ref.read(phoneStoreProvider).account();
    if (!ref.mounted || kept == null) return _ask();
    final life = AppLifecycleListener(onResume: confirm);
    _asksAgain = Timer.periodic(_askAgainAfter, (_) => confirm());
    final late = Timer(_isLateAfter, ref.read(firstAnswerProvider.notifier).late);
    ref.onDispose(() {
      _asksAgain?.cancel();
      late.cancel();
      life.dispose();
    });
    // بعد أن يظهر ما في الهاتف، فلا يسبقه جواب سريع ثم يُكتب فوقه
    Timer.run(confirm);
    return kept.content;
  }

  /// تنتهي حين يجيب السيرفر أو يتعذر سؤاله
  Future<void> confirm() => _asking ??= _confirm().whenComplete(() => _asking = null);

  Future<void> _confirm() async {
    if (!ref.mounted || ref.read(serverAnsweredProvider)) return;
    try {
      final me = await _ask();
      _asksAgain?.cancel();
      if (ref.mounted) state = AsyncData(me);
    } on ApiFailure {
      // ونسأل بعد قليل
      if (ref.mounted) ref.read(firstAnswerProvider.notifier).late();
    }
  }

  /// ما يُحفظ يُكتب قبل أن تُقرأ القوائم، فلا تُكتب قائمة لغير صاحبها
  Future<MemberMe?> _ask() async {
    final store = ref.read(phoneStoreProvider);
    final json = await ref.read(apiProvider).whoAmI('/merchant-app/me');
    if (ref.mounted) await store.keepAccount(json);
    if (ref.mounted) ref.read(firstAnswerProvider.notifier).came();
    return json == null ? null : MemberMe.fromJson(json);
  }

  /// خرج، أو بدّل مكان عمله: لا يبقى في الهاتف شيء مما قبلها، ونسأل من جديد
  Future<void> again() async {
    await ref.read(phoneStoreProvider).forget();
    if (ref.mounted) ref.invalidateSelf();
  }
}

final meProvider = AsyncNotifierProvider<Me, MemberMe?>(Me.new);

/// متى عرفنا ما يُعرض الآن، إذا فُتح التطبيق من الهاتف وهو بلا إنترنت. null: لا شيء يقال
final openedFromProvider = Provider<String?>((ref) {
  ref.watch(workplaceProvider);
  final isOffline = ref.watch(firstAnswerProvider) == FirstAnswer.none;
  return isOffline ? ref.read(phoneStoreProvider).openedFrom : null;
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
