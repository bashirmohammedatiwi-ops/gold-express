import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:go_router/go_router.dart';

import '../day/work_day.dart';
import '../store/heard_approvals.dart';
import 'asks_merchant.dart';
import 'record.dart';

/// يأخذ الزبون قسماً أو يبدّلها: ما الذي يرجع، وكم يدفع. التاجر يوافق أولاً
class BackScreen extends ConsumerStatefulWidget {
  const BackScreen(this.number, this.kind, {super.key});
  final String number;
  final AmountKind kind;

  @override
  ConsumerState<BackScreen> createState() => _BackScreenState();
}

class _BackScreenState extends ConsumerState<BackScreen> with Submitting, AsksMerchant {
  static const _mostPieces = 99;
  static const _mostAmount = 100000000;

  final _typed = TextEditingController();
  final _what = TextEditingController();
  int _pieces = 1;

  bool get _isSwap => widget.kind == AmountKind.swap;

  @override
  void dispose() {
    _typed.dispose();
    _what.dispose();
    super.dispose();
  }

  void _count(int by) => setState(() => _pieces = (_pieces + by).clamp(1, _mostPieces));

  Future<void> _ask(int amount) => ask(
    widget.number,
    amount: amount,
    wish: {
      'back': {'kind': widget.kind.code, 'pieces': _pieces, 'what': _what.text.trim()},
    },
  );

  @override
  Widget build(BuildContext context) =>
      OfStop(widget.number, builder: (context, day, stop) => _form(stop));

  Widget _form(WorkStop stop) {
    final current = stop.amount;
    final isPrepaid = current == 0;
    // في التبديل غالباً لا يتغير المبلغ
    if (_typed.text.isEmpty && _isSwap) _typed.text = formatNumber(current);
    final amount = amountIn(_typed);
    final isPriced = _isSwap || isPrepaid || (_typed.text.isNotEmpty && amount < current);
    final isReady = _what.text.trim().length > 1 && isPriced;
    return AppScreen(
      title: widget.kind.label,
      subtitle: stop.name,
      onBack: () => context.go('/day/${stop.number}/different'),
      footer: [
        ?failureNotice,
        AppButton(
          'أرسل للتاجر وأكمل غيرها',
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: isReady ? () => _ask(amount) : null,
        ),
      ],
      children: [
        AppCard(
          spacing: 14,
          children: [
            AppField(
              _isSwap ? 'ما الذي تستلمه من الزبون؟' : 'ما الذي لم يأخذه؟',
              controller: _what,
              hint: 'مثال: قميص أزرق وحذاء',
              error: errorOf('back.what'),
              onChanged: (_) => setState(() {}),
            ),
            Row(
              spacing: 10,
              children: [
                const Expanded(child: Text('كم قطعة ترجع؟', style: Texts.strong)),
                _Step(LucideIcons.minus, 'أنقص قطعة', onTap: _pieces > 1 ? () => _count(-1) : null),
                Semantics(
                  liveRegion: true,
                  child: SizedBox(
                    width: 40,
                    child: Text('$_pieces', textAlign: TextAlign.center, style: Texts.figure),
                  ),
                ),
                _Step(LucideIcons.plus, 'زد قطعة', onTap: () => _count(1)),
              ],
            ),
          ],
        ),
        if (!isPrepaid || _isSwap)
          PaysCard(
            _typed,
            current: current,
            most: _isSwap ? _mostAmount : null,
            error: errorOf('amount'),
            onChanged: () => setState(() {}),
          ),
        ?byPhone(
          stop,
          Wish(kind: widget.kind, amount: amount, pieces: _pieces),
          back: '${_what.text.trim()} (عدد القطع: $_pieces)',
        ),
        Text(
          'لا تسلّم قبل موافقة التاجر. ما يرجع يبقى معك حتى المخزن.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}

class _Step extends StatelessWidget {
  const _Step(this.icon, this.label, {required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => IconButton.outlined(
    onPressed: onTap,
    tooltip: label,
    constraints: const BoxConstraints(minWidth: 56, minHeight: 56),
    icon: Icon(icon),
  );
}
