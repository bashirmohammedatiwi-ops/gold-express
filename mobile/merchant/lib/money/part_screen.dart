import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

/// جزء من المبلغ. حق الشحنة لا يُقسم، فقد يصله أقل مما كتب، ويعرفه قبل أن يطلب
class PartScreen extends ConsumerStatefulWidget {
  const PartScreen(
    this.money, {
    super.key,
    required this.failure,
    required this.onBack,
    required this.onSend,
  });
  final OwnMoney money;

  /// لماذا لم يُقبل طلبه
  final Widget? failure;
  final VoidCallback onBack;
  final Future<void> Function(int amount) onSend;

  @override
  ConsumerState<PartScreen> createState() => _PartScreenState();
}

class _PartScreenState extends ConsumerState<PartScreen> with Submitting {
  static const _format = DigitsOnly(9, isGrouped: true);

  /// حتى يفرغ من الكتابة
  static const _pause = Duration(milliseconds: 400);

  final _typed = TextEditingController();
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
    setState(() {
      _offer = null;
      failure = null;
    });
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

  @override
  Widget build(BuildContext context) {
    final OwnMoney(:minimum, :available) = widget.money;
    final offer = _offer;
    final isEnough = offer != null && offer.amount >= minimum;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) widget.onBack();
      },
      child: AppScreen(
        title: 'كم تريد؟',
        subtitle: 'من ${formatNumber(minimum)} إلى ${formatNumber(available)}',
        isBlue: true,
        onBack: widget.onBack,
        footer: [
          SlideToConfirm(
            isEnough ? 'اطلب ${formatNumber(offer.amount)}' : 'اطلبه',
            lockedBy: _wanted == 0 ? 'اكتب المبلغ' : null,
            onConfirmed: isEnough ? () => widget.onSend(_wanted) : null,
          ),
        ],
        children: [
          HoldToPaste(
            _typed,
            format: _format,
            onChanged: _onTyped,
            child: SizedBox(
              height: isShortPhone(context) ? 58 : 76,
              child: FittedBox(
                child: Text(
                  _typed.text.isEmpty ? '0' : _typed.text,
                  style: Texts.figure.copyWith(
                    color: _typed.text.isEmpty ? Palette.onHeroMuted : Palette.onHero,
                  ),
                ),
              ),
            ),
          ),
          widget.failure ??
              failureNotice ??
              Text(
                offer == null ? '' : _said(offer, minimum),
                textAlign: TextAlign.center,
                style: Texts.body.copyWith(color: Palette.onHeroMuted),
              ),
          TypingPad(_typed, format: _format, onChanged: _onTyped),
        ],
      ),
    );
  }

  String _said(PayoutOffer offer, int minimum) {
    final PayoutOffer(:amount, :lineCount, :smallest) = offer;
    if (amount < minimum) {
      return 'أقل ما تطلبه ${formatNumber(smallest > minimum ? smallest : minimum)}';
    }
    return amount == _wanted
        ? 'يصلك كما كتبت'
        : 'حق الشحنة لا يُقسم، فيصلك ${formatNumber(amount)} من ${countParcels(lineCount)} كاملة';
  }
}
