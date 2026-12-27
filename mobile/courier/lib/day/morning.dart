import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../stop/change_card.dart';
import 'day_figures.dart';
import 'day_header.dart';
import 'day_sync.dart';
import 'work_day.dart';

/// بداية الدوام: يوافق على ما بعهدته قبل أن يخرج
class Morning extends ConsumerStatefulWidget {
  const Morning(this.day, {super.key});
  final WorkDay day;

  @override
  ConsumerState<Morning> createState() => _MorningState();
}

class _MorningState extends ConsumerState<Morning> with Submitting {
  /// قال إن العدد خطأ. لا تُفتح القائمة حتى يصححها المشرف
  bool _isWrong = false;

  CourierDay get _server => widget.day.server;
  int get _count => _server.offer.fresh + _server.offer.kept;

  /// ما وافق عليه هو ما رآه. إذا تغير قبل وصول موافقته يعود السيرفر بالعدد الجديد
  Future<void> _accept() async {
    await submit(
      () => ref.read(apiProvider).post('/couriers/${_server.courierId}/day/accept', {
        'count': _count,
        'amount': _server.offer.amount,
      }),
    );
    if (mounted) await ref.read(daySyncProvider.notifier).now();
  }

  @override
  Widget build(BuildContext context) {
    final offered = widget.day.inState(StopState.offered);
    final kept = offered.where((stop) => stop.stop.isFromBefore).toList();
    final fresh = offered.length - kept.length;
    final changed = offered.where((stop) => stop.isChanged).toList();
    final later = widget.day.inState(StopState.later).length;
    final muted = context.palette.muted;
    return AppScreen(
      title: 'أهلاً ${firstName(_server.courierName)}',
      subtitle: formatFullDay(_server.day),
      isBlue: true,
      actions: [DayDownload(_server.courierId)],
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: _count == 0
          ? const []
          : [
              ?failureNotice,
              SlideToConfirm(
                'معي ${countParcels(_count)}',
                lockedBy: 'أجب عن التغيير أولاً',
                onConfirmed: changed.isEmpty ? _accept : null,
              ),
              AppButton(
                'العدد خطأ',
                kind: ButtonKind.plain,
                onPressed: () => setState(() => _isWrong = true),
              ),
            ],
      children: [
        if (_isWrong) _WrongCount(_server),
        for (final stop in changed)
          ChangeCard(
            stop,
            children: [
              for (final change in stop.stop.changes.take(1))
                ChangeAnswer(change, key: ValueKey(change.id)),
            ],
          ),
        if (_count == 0)
          const AppCard(children: [Text('لا شحنات لك الآن. تظهر هنا بعد أن يمسحها المخزن باسمك.')])
        else
          Ticket(
            stub: StubAmount('نقدها كلها', formatNumber(_server.offer.amount)),
            children: [
              Text('عندك اليوم', style: Texts.body.copyWith(color: muted)),
              HugeCount(_count, parcelsWord(_count)),
              const SizedBox(height: 12),
              CountPair((fresh, 'جديدة'), (kept.length, 'باقية معك')),
            ],
          ),
        if (_count > 0 && !_isWrong)
          const Text(
            'عدّها مع موظف المخزن قبل أن توافق.',
            textAlign: TextAlign.center,
            style: TextStyle(color: Palette.onHeroMuted),
          ),
        if (kept.isNotEmpty)
          AppCard(
            padding: const EdgeInsets.symmetric(horizontal: AppCard.side),
            children: [
              Disclosure(
                'الباقية معك (${kept.length})',
                children: [
                  for (final stop in kept)
                    LineRow(
                      title: stop.name,
                      note: [stop.area, ?stop.resultText].join('، '),
                      aside: Text(
                        'يومها ${stop.stop.dayNumber}',
                        style: Texts.small.copyWith(color: muted),
                      ),
                    ),
                ],
              ),
            ],
          ),
        if (later > 0)
          Text(
            'ومعك $later موعدها يوم آخر، لا تدخل قائمة اليوم.',
            style: Texts.small.copyWith(color: Palette.onHeroMuted),
          ),
      ],
    );
  }
}

class _WrongCount extends StatelessWidget {
  const _WrongCount(this.server);
  final CourierDay server;

  @override
  Widget build(BuildContext context) => AppCard(
    tone: CardTone.waiting,
    children: [
      const Text('لا توافق حتى يصير العدد صحيحاً.', style: Texts.strong),
      const Text('عدّها مع موظف المخزن. ما يمسحه أو يحذفه يظهر هنا وحده.'),
      if (server.branchPhone case final phone?)
        AppButton(
          'اتصل بالفرع',
          icon: LucideIcons.phone,
          onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
        ),
    ],
  );
}
