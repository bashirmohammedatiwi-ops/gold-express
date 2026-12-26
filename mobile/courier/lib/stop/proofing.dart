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
  });
  final CodeStep step;

  /// آخر رقمين من الهاتف الذي وصله الرمز
  final String? tail;
  final CodeWay? code;
  final TakenPhoto? photo;

  /// بلا إنترنت: قالت له المتابعة بالهاتف إنها تحققت. السيرفر يعرف إن كان ذلك صحيحاً
  final bool isVouched;

  Proofing copyWith({
    CodeStep? step,
    String? tail,
    CodeWay? code,
    TakenPhoto? photo,
    bool? isVouched,
  }) => Proofing(
    step: step ?? this.step,
    tail: tail ?? this.tail,
    code: code ?? this.code,
    photo: photo ?? this.photo,
    isVouched: isVouched ?? this.isVouched,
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

  Future<void> send() async {
    final sent = CodeSent.fromJson(await _api.post(_path, {'to': 'customer'}));
    final isAgain = state.step != CodeStep.start;
    state = state.copyWith(step: isAgain ? CodeStep.resent : CodeStep.sent, tail: sent.tail);
  }

  /// تتصل المتابعة بالزبون وتقرأ له رمزاً بديلاً
  Future<void> askHelp() async {
    await _api.post('$_path/help');
    state = state.copyWith(step: CodeStep.helped);
  }

  Future<void> askOwner() async {
    await _api.post(_path, {'to': 'owner'});
    state = state.copyWith(step: CodeStep.owner);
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
