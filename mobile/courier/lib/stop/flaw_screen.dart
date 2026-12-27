import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import 'record.dart';

/// تالفة أو محتواها خطأ: لا يأخذ مالاً، ويصوّر ما رآه لتُفتح عليه قضيتها
class FlawScreen extends ConsumerStatefulWidget {
  const FlawScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<FlawScreen> createState() => _FlawScreenState();
}

class _FlawScreenState extends ConsumerState<FlawScreen> with Recording {
  static const _kinds = [
    ('تالفة أو ناقصة', FailureReason.damagedOrMissing),
    ('محتوى خطأ', FailureReason.wrongContent),
  ];

  final _taken = <FlawShot, TakenPhoto>{};
  final _seen = TextEditingController();
  late FailureReason _reason = FailureReason.damagedOrMissing;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final asked = GoRouterState.of(context).uri.queryParameters['reason'];
    if (asked != null) _reason = FailureReason.of(asked);
  }

  @override
  void dispose() {
    _seen.dispose();
    super.dispose();
  }

  Future<void> _take(FlawShot shot) async {
    final photo = await ref.read(takePhotoProvider)(PhotoSource.camera);
    if (photo != null && mounted) setState(() => _taken[shot] = photo);
  }

  Future<void> _record(WorkStop stop) => record(
    stop,
    CourierResult.failAttempt,
    reason: _reason,
    note: _seen.text.trim().isEmpty ? null : _seen.text.trim(),
    photos: [for (final shot in _reason.shots) _taken[shot]!],
  );

  FlawShot? get _next => _reason.shots.where((shot) => !_taken.containsKey(shot)).firstOrNull;

  @override
  Widget build(BuildContext context) => OfStop(
    widget.number,
    builder: (context, day, stop) => AppScreen(
      title: 'تالفة أو محتوى خطأ',
      subtitle: stop.name,
      onBack: () => backToStop(context, ref, stop.number),
      footer: [
        if (_next case final shot?)
          AppButton(
            'صوّر ${shot.label}',
            kind: ButtonKind.gold,
            icon: LucideIcons.camera,
            onPressed: () => _take(shot),
          )
        else
          AppButton('سجّلها وأكمل غيرها', kind: ButtonKind.gold, onPressed: () => _record(stop)),
      ],
      children: [
        const Notice('لا تأخذ المبلغ. تعود معك إلى الفرع، ونفتح قضيتها.', tone: Tone.bad),
        Row(
          spacing: 10,
          children: [
            for (final (label, reason) in _kinds)
              Expanded(
                child: AppButton(
                  label,
                  kind: reason == _reason ? ButtonKind.brand : ButtonKind.plain,
                  onPressed: () => setState(() => _reason = reason),
                ),
              ),
          ],
        ),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 10,
          children: [
            for (final shot in _reason.shots)
              Expanded(
                child: _Shot(
                  shot,
                  photo: _taken[shot],
                  isNext: shot == _next,
                  onTap: () => _take(shot),
                ),
              ),
          ],
        ),
        AppField(
          'ماذا رأيت؟ (اختياري)',
          controller: _seen,
          lines: 3,
          hint: 'مثال: العلبة مفتوحة، والكوب مكسور',
        ),
      ],
    ),
  );
}

/// مكان صورة بعرض ثلثها. التي ينتظرها الآن ذهبية
class _Shot extends StatelessWidget {
  const _Shot(this.shot, {required this.photo, required this.isNext, required this.onTap});
  final FlawShot shot;
  final TakenPhoto? photo;
  final bool isNext;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Semantics(
      button: true,
      image: photo != null,
      label: photo == null ? shot.label : '${shot.label}، صُوّرت',
      excludeSemantics: true,
      onTap: onTap,
      child: Column(
        spacing: 6,
        children: [
          AspectRatio(
            aspectRatio: 1,
            child: Material(
              color: isNext ? palette.goldWash : palette.wash,
              borderRadius: context.shape.control,
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: onTap,
                child: switch (photo) {
                  final photo? => Image.memory(photo.bytes, fit: BoxFit.cover),
                  null => Icon(
                    LucideIcons.camera,
                    size: 26,
                    color: isNext ? palette.goldText : palette.muted,
                  ),
                },
              ),
            ),
          ),
          Text(shot.label, textAlign: TextAlign.center, style: Texts.body),
        ],
      ),
    );
  }
}
