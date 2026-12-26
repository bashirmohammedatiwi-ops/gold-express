import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import 'money_data.dart';

Future<void> askForMoney(BuildContext context, OwnMoney money) =>
    showSheet<void>(context, title: 'طلب استلام المال', child: _Request(money));

/// المبلغ كله، ومن أين ومتى ولمن. الجزء والطريقة لمن يريد غير المعتاد
class _Request extends ConsumerStatefulWidget {
  const _Request(this.money);
  final OwnMoney money;

  @override
  ConsumerState<_Request> createState() => _RequestState();
}

class _RequestState extends ConsumerState<_Request> with Submitting {
  /// حتى يفرغ من الكتابة
  static const _pause = Duration(milliseconds: 400);

  /// رقم الطلب نفسه إذا انقطع الاتصال وأُعيد، فلا يُسجل طلبان
  final _requestId = const Uuid().v4();
  final _typed = TextEditingController();
  late PayoutMethod _method = widget.money.destination.method;
  bool _isPart = false;
  PayoutOffer? _offer;
  Timer? _waiting;

  @override
  void dispose() {
    _waiting?.cancel();
    _typed.dispose();
    super.dispose();
  }

  int get _wanted => int.tryParse(digitsOf(_typed.text)) ?? 0;

  void _onTyped() {
    _waiting?.cancel();
    setState(() => _offer = null);
    if (_wanted > 0) _waiting = Timer(_pause, _readOffer);
  }

  Future<void> _readOffer() async {
    final wanted = _wanted;
    await submit(() async {
      final offer = PayoutOffer.fromJson(
        await ref.read(apiProvider).get('/merchant-app/payout-offer', {'amount': wanted}),
      );
      // ربما غيّر المبلغ أثناء السؤال
      if (mounted && wanted == _wanted) setState(() => _offer = offer);
    });
    if (mounted && wanted != _wanted) _onTyped();
  }

  Future<void> _send() async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/payouts', {
        'requestId': _requestId,
        'amount': _isPart ? _wanted : null,
        'method': _method.code,
      }),
    );
    if (!mounted) return;
    refreshMoney(ref);
    if (isDone) {
      Navigator.pop(context);
      showToast(context, 'وصل طلبك. نرد حتى ${formatMoment(widget.money.replyBy)}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final OwnMoney(:available, :minimum, :branchName, :replyBy, :destination) = widget.money;
    final amount = _isPart ? _offer?.amount : available;
    final isEnough = amount != null && amount > 0 && (!_isPart || amount >= minimum);
    final isAtBranch = _method == PayoutMethod.atBranch;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        if (_isPart) ...[
          AppField(
            'كم تريد؟',
            controller: _typed,
            kind: FieldKind.amount,
            autofocus: true,
            hint: 'من ${formatNumber(minimum)} إلى ${formatNumber(available)}',
            onChanged: (_) => _onTyped(),
          ),
          if (_offer case final offer?) _OfferText(offer, wanted: _wanted, minimum: minimum),
        ] else
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(formatNumber(available), style: Texts.figure.copyWith(fontSize: 44)),
          ),
        Column(
          children: [
            _Fact('كيف', isAtBranch ? 'تستلمه نقداً من $branchName' : 'نرسله إليك نقداً'),
            _Fact('نرد عليك', 'حتى ${formatMoment(replyBy)}'),
            _Fact(
              'المستلم',
              destination.receivers.isEmpty
                  ? 'من يحضر، باسمه في هويته'
                  : destination.receivers.join('، أو '),
            ),
          ],
        ),
        ?failureNotice,
        AppButton(
          _isPart && isEnough ? 'اطلب ${formatNumber(amount)}' : 'اطلبها',
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: isEnough ? _send : null,
        ),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton(
                _isPart ? 'كل المبلغ' : 'جزء منه',
                kind: ButtonKind.quiet,
                onPressed: () => setState(() => _isPart = !_isPart),
              ),
            ),
            if (ref.watch(nowProvider).job == MemberJob.owner)
              Expanded(
                child: AppButton(
                  isAtBranch ? 'أرسلوه إليّ' : 'أستلمه من الفرع',
                  kind: ButtonKind.quiet,
                  onPressed: () => setState(
                    () => _method = isAtBranch ? PayoutMethod.sent : PayoutMethod.atBranch,
                  ),
                ),
              ),
          ],
        ),
      ],
    );
  }
}

/// حق الشحنة لا يُقسم، فقد يصله أقل مما كتب. يعرفه قبل أن يطلب
class _OfferText extends StatelessWidget {
  const _OfferText(this.offer, {required this.wanted, required this.minimum});
  final PayoutOffer offer;
  final int wanted;
  final int minimum;

  @override
  Widget build(BuildContext context) {
    final PayoutOffer(:amount, :lineCount, :smallest) = offer;
    if (amount < minimum) {
      return Notice(
        'أقل ما تطلبه ${formatNumber(smallest > minimum ? smallest : minimum)}.',
        tone: Tone.warn,
      );
    }
    return Notice(
      amount == wanted
          ? 'يصلك ${formatNumber(amount)} كما كتبت.'
          : 'يصلك ${formatNumber(amount)}، حق ${formatNumber(lineCount)} من شحناتك كاملة. '
                'حق الشحنة لا يُقسم.',
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.name, this.value);
  final String name;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      spacing: 16,
      children: [
        Text(name, style: Texts.body.copyWith(color: context.palette.muted)),
        Expanded(
          child: Text(value, textAlign: TextAlign.end, style: Texts.strong),
        ),
      ],
    ),
  );
}
