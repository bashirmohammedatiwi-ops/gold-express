import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../home/where_now.dart';
import '../session/me.dart';
import 'notice_data.dart';
import 'notice_destination.dart';

enum _View {
  all('الكل'),
  unread('غير مقروء'),
  read('مقروء');

  const _View(this.label);
  final String label;

  bool includes(AppNotice item) => switch (this) {
    _View.all => true,
    _View.unread => !item.isRead,
    _View.read => item.isRead,
  };
}

enum _Topic {
  all('كل الأنواع', {}),
  announcements('الإعلانات', {AppNoticeOpensWhat.announcement}),
  orders('الطلبات', {
    AppNoticeOpensWhat.shipment,
    AppNoticeOpensWhat.needs,
    AppNoticeOpensWhat.arrivedToday,
  }),
  pickups('الاستلام والتسليم', {AppNoticeOpensWhat.pickups, AppNoticeOpensWhat.handover}),
  money('المال والتعويضات', {AppNoticeOpensWhat.payout, AppNoticeOpensWhat.compensation}),
  help('التذاكر', {AppNoticeOpensWhat.ticket});

  const _Topic(this.label, this.kinds);
  final String label;
  final Set<AppNoticeOpensWhat> kinds;
}

class NoticesScreen extends ConsumerWidget {
  const NoticesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final member = ref.watch(nowProvider).memberId;
    return _InboxScreen(member, key: ValueKey(member));
  }
}

class _InboxScreen extends ConsumerStatefulWidget {
  const _InboxScreen(this.member, {super.key});
  final int member;

  @override
  ConsumerState<_InboxScreen> createState() => _InboxState();
}

class _InboxState extends ConsumerState<_InboxScreen> with Submitting {
  _View _view = _View.all;
  _Topic _topic = _Topic.all;
  String _query = '';

  bool get _current =>
      mounted &&
      ref.read(workplaceProvider) == widget.member &&
      ModalRoute.of(context)?.isCurrent == true;

  Future<void> _open(AppNotice item) async {
    if (isBusy || !_current) return;
    if (!item.isRead) {
      final saved = await submit(
        () => ref.read(inboxProvider(widget.member).notifier).mark(item.id, andOlder: false),
      );
      if (!saved || !_current) return;
    }
    if (!mounted) return;
    // عند عودة الخادم قد يكون العمل أو الدور قد تغيّر.
    final target = destinationFor(ref.read(nowProvider), item.opens);
    if (target == null) return;
    if (target.view case final view?) {
      final day = DateTime.now()
          .toUtc()
          .add(const Duration(hours: 3))
          .toIso8601String()
          .substring(0, 10);
      openOrders(
        context,
        ref,
        view,
        today: item.opens.what == AppNoticeOpensWhat.arrivedToday && item.opens.id == day,
      );
    } else {
      await context.push<void>(target.path);
    }
  }

  @override
  Widget build(BuildContext context) {
    final inbox = inboxProvider(widget.member);
    final found = ref.watch(inbox);
    final unread = found.value?.unread;
    return AppScreen(
      title: 'التنبيهات',
      subtitle: unread == null ? null : 'غير مقروء: ${formatNumber(unread)}',
      onBack: () => context.canPop() ? context.pop() : context.go('/'),
      onRefresh: isBusy
          ? null
          : () {
              ref.invalidate(unreadProvider(widget.member));
              return ref.refresh(inbox.future);
            },
      children: [
        SearchBox(
          hint: 'ابحث في التنبيهات',
          query: _query,
          onSearch: (text) => setState(() => _query = text),
        ),
        ChoiceChips(
          options: [for (final view in _View.values) (view, view.label)],
          chosen: _view,
          onChoose: (view) => setState(() => _view = view),
        ),
        ChoiceChips(
          options: [for (final topic in _Topic.values) (topic, topic.label)],
          chosen: _topic,
          onChoose: (topic) => setState(() => _topic = topic),
        ),
        ?failureNotice,
        Loaded(found, onRetry: () => ref.invalidate(inbox), builder: _list),
      ],
    );
  }

  Widget _list(NoticeList page) {
    final term = normalizeCode(_query);
    final specific = term.isNotEmpty || _topic != _Topic.all;
    final filtered = specific || _view != _View.all;
    final shown = page.items.where(_view.includes).where((item) {
      if (_topic != _Topic.all && !_topic.kinds.contains(item.opens.what)) return false;
      return term.isEmpty ||
          normalizeCode(inOrderWords('${item.title} ${item.text} ${item.opens.id}')).contains(term);
    }).toList();
    final notifier = ref.read(inboxProvider(widget.member).notifier);
    final next = page.nextCursor != null;
    final unread = page.items.any((item) => !item.isRead);
    return Column(
      spacing: 14,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (specific)
          AppButton(
            'امسح التصفية',
            kind: ButtonKind.quiet,
            onPressed: () => setState(() {
              _view = _View.all;
              _query = '';
              _topic = _Topic.all;
            }),
          ),
        if (!filtered && page.unread > 0 && !unread && !next)
          const Notice('وصل تنبيه جديد. اسحب لتحديث التنبيهات.', tone: Tone.neutral),
        if (!filtered && page.unread > 0 && (unread || next) && page.items.isNotEmpty)
          AppButton(
            'قرأتها كلها',
            kind: ButtonKind.quiet,
            onPressed: isBusy
                ? null
                : () => submit(() => notifier.mark(page.items.first.id, andOlder: true)),
          ),
        if (filtered && next)
          const Text(
            'التصفية في التنبيهات المحمّلة. اختر «عرض الأقدم» لمراجعة المزيد.',
            style: Texts.small,
          ),
        if (shown.isEmpty)
          AppCard(
            children: [
              Text(
                next || specific
                    ? 'لا تنبيه مطابق في المحمّل.'
                    : switch (_view) {
                        _View.all => 'لا تنبيه بعد. إذا احتجنا إليك أو وصل مالك أخبرناك هنا.',
                        _View.unread =>
                          page.unread == 0 ? 'قرأت كل التنبيهات.' : 'اسحب لتحديث التنبيهات.',
                        _View.read => 'لا تنبيه مقروء بعد.',
                      },
              ),
            ],
          )
        else
          AppCard.rows([for (final item in shown) _row(item)]),
        if (isBusy) const LinearProgressIndicator(),
        if (next)
          AppButton(
            'عرض الأقدم',
            kind: ButtonKind.quiet,
            onPressed: isBusy ? null : () => submit(notifier.more),
          ),
      ],
    );
  }

  Widget _row(AppNotice item) {
    final target = destinationFor(ref.read(nowProvider), item.opens);
    // ما كتبه موظف في إعلان يبقى بكلامه، وكلامنا عن الطلبات بكلمتها
    final say = item.opens.what == AppNoticeOpensWhat.announcement
        ? (String own) => own
        : inOrderWords;
    return LineRow(
      key: ValueKey(item.id),
      title: say(item.title),
      label: item.isRead ? null : 'جديد',
      mark: Dot(item.isRead ? Tone.neutral : Tone.warn),
      detail: say(item.text),
      note: formatMoment(item.at),
      aside: target == null ? const SizedBox.shrink() : null,
      onTap: isBusy || (item.isRead && target == null) ? null : () => _open(item),
    );
  }
}
