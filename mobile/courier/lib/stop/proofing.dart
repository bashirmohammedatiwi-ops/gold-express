import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// أين وصل مع الرمز. كل خطوة تُفتح بعد أن لا تنفع التي قبلها
enum CodeStep { start, sent, resent, helped, owner }

/// ما جمعه عند الباب قبل أن يسجل التسليم. يبقى إذا خرج من الشاشة ورجع
class Proofing {
  const Proofing({
    this.step = CodeStep.start,
    this.tail,
    this.code,
    this.photo,
    this.isVouched = false,
    this.hasNoMessages = false,
    this.isBusy = false,
    this.failure,
  });
  final CodeStep step;

  /// آخر رقمين من الهاتف الذي وصله الرمز
  final String? tail;
  final CodeWay? code;
  final TakenPhoto? photo;

  /// بلا إنترنت: قالت له المتابعة بالهاتف إنها تحققت. السيرفر يعرف إن كان ذلك صحيحاً
  final bool isVouched;

  /// الشركة لا ترسل رسائل بعد: المتابعة تقرأ الرمز للزبون، ولا شيء بعدها
  final bool hasNoMessages;

  /// طلب الرمز في الطريق، أو لماذا لم يصل. زره في البطاقة أو أسفل الشاشة، والسبب في البطاقة
  final bool isBusy;
  final ApiFailure? failure;

  /// رسائلنا متوقفة أو انقطع الإنترنت: المتابعة تكمل معه بالهاتف
  bool get isCut => failure?.status == 0 || failure?.status == 503;

  /// failure وisBusy تُمحيان مع كل تغيير لا يذكرهما
  Proofing copyWith({
    CodeStep? step,
    String? tail,
    CodeWay? code,
    TakenPhoto? photo,
    bool? isVouched,
    bool? hasNoMessages,
    bool isBusy = false,
    ApiFailure? failure,
  }) => Proofing(
    step: step ?? this.step,
    tail: tail ?? this.tail,
    code: code ?? this.code,
    photo: photo ?? this.photo,
    isVouched: isVouched ?? this.isVouched,
    hasNoMessages: hasNoMessages ?? this.hasNoMessages,
    isBusy: isBusy,
    failure: failure,
  );

  /// ما ينقصه ليسلّم. القاعدة نفسها في السيرفر، ويحكم بها عندما تصله النتيجة
  Missing missing(ProofNeed need, CodeWay? known) {
    final code = this.code ?? known;
    if (need == ProofNeed.none || isVouched) return Missing.nothing;
    if (code == CodeWay.substitute && photo == null) return Missing.photoToo;
    if (code != null || need == ProofNeed.codeOrPhoto && photo != null) return Missing.nothing;
    return need == ProofNeed.codeValue ? Missing.code : Missing.codeOrPhoto;
  }
}

enum Missing { nothing, codeOrPhoto, code, photoToo }

class ProofingOf extends Notifier<Proofing> {
  ProofingOf(this.number);
  final String number;

  @override
  Proofing build() => const Proofing();

  Api get _api => ref.read(apiProvider);
  String get _path => '/courier-app/stops/$number/code';

  Future<void> send() => _step(CodeStep.sent, _toCustomer);
  Future<void> sendAgain() => _step(CodeStep.resent, _toCustomer);

  /// تتصل المتابعة بالزبون وتقرأ له رمزاً بديلاً
  Future<void> askHelp() => _step(CodeStep.helped, () async {
    await _api.post('$_path/help');
    return null;
  });

  Future<void> askOwner() => _step(CodeStep.owner, () async {
    await _api.post(_path, {'to': 'owner'});
    return null;
  });

  Future<String?> _toCustomer() async =>
      CodeSent.fromJson(await _api.post(_path, {'to': 'customer'})).tail;

  /// الخطوة لا تُفتح قبل أن تنجح. run يعيد آخر الرقم الذي وصله الرمز
  Future<void> _step(CodeStep next, Future<String?> Function() run) async {
    if (state.isBusy) return;
    state = state.copyWith(isBusy: true);
    try {
      final tail = await run();
      if (ref.mounted) state = state.copyWith(step: next, tail: tail);
    } on ApiFailure catch (failure) {
      if (!ref.mounted) return;
      // مطفأة عندنا أو معطلة عند الشركة المرسلة: الزبون واقف، فلا ننتظرها
      if (const {'messages_off', 'message_not_sent'}.contains(failure.code)) {
        state = state.copyWith(hasNoMessages: true);
        return askHelp();
      }
      state = state.copyWith(failure: failure);
    }
  }

  Future<void> check(String code) async {
    final proof = StopProof.fromJson(await _api.post('$_path/check', {'code': code}));
    state = state.copyWith(code: proof.code);
  }

  Future<void> take() async {
    final photo = await ref.read(takePhotoProvider)(PhotoSource.camera);
    if (photo == null || !ref.mounted) return;
    state = state.copyWith(photo: TakenPhoto(photo.bytes, takenAt: photo.takenAt ?? clock.now()));
  }

  void vouched() => state = state.copyWith(isVouched: true);
}

final proofingProvider = NotifierProvider.family<ProofingOf, Proofing, String>(ProofingOf.new);
