import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'theme.dart';

/// سحبة من اليمين إلى اليسار لما لا يُراد أن يحدث بلمسة: المال والعهدة.
/// لقارئ الشاشة ولوحة المفاتيح زر عادي باسم [label]
class SlideToConfirm extends StatefulWidget {
  const SlideToConfirm(this.label, {super.key, required this.onConfirmed, this.lockedBy});

  /// ما يحدث، بمبلغه: «استلمت 50,000»
  final String label;

  /// null: مقفل. يبقى المقبض في آخره حتى ينتهي، فلا يُسجل مرتين
  final Future<void> Function()? onConfirmed;

  /// لماذا هو مقفل، مكتوب عليه
  final String? lockedBy;

  @override
  State<SlideToConfirm> createState() => _SlideToConfirmState();
}

class _SlideToConfirmState extends State<SlideToConfirm> with TickerProviderStateMixin {
  static const _height = 66.0;
  static const _knob = Size(64, 54);
  static const _gap = 6.0;

  /// أقل منها يرجع المقبض
  static const _enough = 0.72;

  /// حافة الشاشة لإيماءة الرجوع في الهاتف
  static const _backGesture = 24.0;

  /// أصابع بقفاز لا تصيب المقبض بالضبط
  static const _slack = 20.0;

  late final _at = AnimationController(vsync: this, duration: const Duration(milliseconds: 200));
  late final _nudge = AnimationController(vsync: this, duration: const Duration(milliseconds: 600));
  bool _isHeld = false;
  bool _isRunning = false;

  bool get _isLocked => widget.onConfirmed == null;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // حركتان تكفيان ليعرف أنه يُسحب
    if (!MediaQuery.disableAnimationsOf(context) && !_isLocked && _nudge.isDismissed) {
      _nudge.repeat(reverse: true, count: 4);
    }
  }

  @override
  void dispose() {
    _at.dispose();
    _nudge.dispose();
    super.dispose();
  }

  Future<void> _confirm() async {
    final onConfirmed = widget.onConfirmed;
    if (_isRunning || onConfirmed == null) return;
    setState(() => _isRunning = true);
    HapticFeedback.lightImpact().ignore();
    _at.value = 1;
    try {
      await onConfirmed();
    } finally {
      if (mounted) {
        setState(() => _isRunning = false);
        await _at.reverse();
      }
    }
  }

  void _start(DragStartDetails drag, double width) {
    final fromEdge = MediaQuery.sizeOf(context).width - drag.globalPosition.dx;
    final fromStart = width - drag.localPosition.dx;
    _isHeld =
        !_isLocked &&
        !_isRunning &&
        fromEdge > _backGesture &&
        fromStart <= _gap + _knob.width + _slack;
    if (_isHeld) _nudge.stop();
  }

  void _end() {
    if (!_isHeld) return;
    _isHeld = false;
    _at.value >= _enough ? _confirm() : _at.reverse();
  }

  @override
  Widget build(BuildContext context) {
    final isLocked = _isLocked;
    final color = isLocked ? Palette.onHero : Palette.onGold;
    return Stack(
      children: [
        ExcludeSemantics(
          child: LayoutBuilder(
            builder: (context, room) {
              final travel = room.maxWidth - _knob.width - _gap * 2;
              return GestureDetector(
                behavior: HitTestBehavior.opaque,
                onHorizontalDragStart: (drag) => _start(drag, room.maxWidth),
                onHorizontalDragUpdate: (drag) {
                  if (_isHeld) _at.value -= drag.primaryDelta! / travel;
                },
                onHorizontalDragEnd: (_) => _end(),
                onHorizontalDragCancel: _end,
                child: Container(
                  constraints: const BoxConstraints(minHeight: _height),
                  decoration: BoxDecoration(
                    color: isLocked ? Ground.veil : Palette.gold,
                    borderRadius: BorderRadius.circular(22),
                  ),
                  child: Stack(
                    alignment: AlignmentDirectional.centerStart,
                    children: [
                      Padding(
                        padding: EdgeInsetsDirectional.fromSTEB(
                          _knob.width + _gap * 2 + 4,
                          10,
                          16,
                          10,
                        ),
                        child: Center(
                          heightFactor: 1,
                          child: Text(
                            isLocked ? widget.lockedBy ?? widget.label : 'اسحب: ${widget.label}',
                            textAlign: TextAlign.center,
                            style: Texts.strong.copyWith(fontSize: 18, color: color),
                          ),
                        ),
                      ),
                      AnimatedBuilder(
                        animation: Listenable.merge([_at, _nudge]),
                        builder: (context, knob) => Transform.translate(
                          offset: Offset(
                            -_gap - _at.value * travel - (_isHeld ? 0 : _nudge.value * 7),
                            0,
                          ),
                          child: knob,
                        ),
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: isLocked ? Ground.veil : Palette.onGold,
                            borderRadius: BorderRadius.circular(17),
                          ),
                          child: SizedBox.fromSize(
                            size: _knob,
                            child: Icon(
                              isLocked ? LucideIcons.lock : LucideIcons.chevronsLeft,
                              size: 26,
                              color: isLocked ? Palette.onHero : Palette.gold,
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
        _PressInstead(
          widget.label,
          lockedBy: isLocked ? widget.lockedBy : null,
          onPressed: isLocked || _isRunning ? null : _confirm,
        ),
      ],
    );
  }
}

/// الزر البديل. في المتصفح تقع لمسة الإصبع على عنصره إذا غطى السحب، فتُسجل بلا سحب:
/// لذلك هو هناك خط رفيع في الوسط، يبلغه قارئ الشاشة ولوحة المفاتيح ولا يبلغه الإصبع
class _PressInstead extends StatelessWidget {
  const _PressInstead(this.label, {required this.lockedBy, required this.onPressed});
  final String label;
  final String? lockedBy;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => Positioned.fill(
    child: Center(
      child: Semantics(
        container: true,
        button: true,
        enabled: onPressed != null,
        label: label,
        hint: lockedBy,
        onTap: onPressed,
        child: const SizedBox(width: double.infinity, height: kIsWeb ? 1 : double.infinity),
      ),
    ),
  );
}
