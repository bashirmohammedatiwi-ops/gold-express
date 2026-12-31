import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import 'notices.dart';

/// ما وصله وهو مشغول: استلام جديد، ورد تاجر، وتغيير، وجواب بلاغ. الضغطة تفتح مكانه
class NoticesScreen extends ConsumerStatefulWidget {
  const NoticesScreen({super.key});

  @override
  ConsumerState<NoticesScreen> createState() => _NoticesScreenState();
}

class _NoticesScreenState extends ConsumerState<NoticesScreen> with Submitting {
  Notices get _notices => ref.read(noticesProvider.notifier);

  /// لا مسار من نص التنبيه: شحنة خرجت من قائمته لا تُفتح
  String? _placeOf(AppNoticeOpens opens) => switch (opens.what) {
    AppNoticeOpensWhat.shipment when ref.watch(workDayProvider)?.stopOf(opens.id) != null =>
      '/day/${opens.id}',
    AppNoticeOpensWhat.pickups => '/merchants',
    AppNoticeOpensWhat.reports => '/help',
    _ => null,
  };

  void _open(AppNotice notice, String? place) {
    // قراءته لا تؤخر ما يفتحه. وإذا لم تصل بقي جديداً
    if (!notice.isRead) unawaited(submit(() => _notices.mark(notice)));
    if (place != null) context.go(place);
  }

  @override
  Widget build(BuildContext context) {
    final pages = ref.watch(noticesProvider);
    final items = pages.value?.items ?? const [];
    return AppScreen(
      title: 'التنبيهات',
      onBack: () => context.go('/day'),
      onRefresh: () => ref.refresh(noticesProvider.future),
      children: [
        ?failureNotice,
        if (items.any((one) => !one.isRead))
          AppButton(
            'قرأتها كلها',
            kind: ButtonKind.quiet,
            isBusy: isBusy,
            onPressed: () => submit(() => _notices.mark(items.first, andOlder: true)),
          ),
        PagedRows(
          pages,
          emptyText: 'لا تنبيه بعد. إذا احتجنا إليك أخبرناك هنا.',
          onRetry: () => ref.invalidate(noticesProvider),
          onMore: _notices.more,
          row: _row,
        ),
      ],
    );
  }

  Widget _row(AppNotice notice) {
    final place = _placeOf(notice.opens);
    return LineRow(
      title: notice.title,
      label: notice.isRead ? null : 'جديد',
      mark: Dot(notice.isRead ? Tone.neutral : Tone.warn),
      detail: notice.text,
      note: formatMoment(notice.at),
      aside: place == null ? const SizedBox.shrink() : null,
      onTap: notice.isRead && place == null ? null : () => _open(notice, place),
    );
  }
}
