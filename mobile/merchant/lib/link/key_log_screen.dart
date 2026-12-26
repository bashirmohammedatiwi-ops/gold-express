import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'link_data.dart';

enum _Side { ours, theirs }

/// آخر ما جرى بين نظامه ونظامنا، ليعرف مبرمجه أين الخطأ بلا سؤالنا
class KeyLogScreen extends ConsumerStatefulWidget {
  const KeyLogScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<KeyLogScreen> createState() => _KeyLogScreenState();
}

class _KeyLogScreenState extends ConsumerState<KeyLogScreen> with Submitting {
  _Side _side = _Side.ours;

  void _refresh() => ref.invalidate(keyLogProvider(widget.id));

  Future<void> _resend(KeyDelivery delivery) async {
    final isSent = await submit(
      () => ref.read(apiProvider).post(keyPath(widget.id, 'deliveries/${delivery.id}/resend')),
    );
    if (!isSent || !mounted) return;
    _refresh();
    showToast(context, 'نرسله الآن من جديد');
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'السجل',
    onBack: () => context.go('/account/link/${widget.id}'),
    onRefresh: () => ref.refresh(keyLogProvider(widget.id).future),
    below: HeaderChoice(
      options: const [(_Side.ours, 'أرسلنا إليه'), (_Side.theirs, 'أرسل إلينا')],
      chosen: _side,
      onChoose: (side) => setState(() => _side = side),
    ),
    children: [
      Loaded(
        ref.watch(keyLogProvider(widget.id)),
        onRetry: _refresh,
        builder: (log) {
          final rows = switch (_side) {
            _Side.ours => log.deliveries.map(_delivery),
            _Side.theirs => log.requests.map(_request),
          };
          return rows.isEmpty
              ? AppCard(
                  children: [
                    Text(
                      _side == _Side.ours
                          ? 'لم نرسل شيئاً بعد. أضف عنوان الإشعارات ثم اضغط «جرّب الآن».'
                          : 'لم يصلنا شيء من نظامك بعد.',
                    ),
                  ],
                )
              : AppCard.rows([...rows]);
        },
      ),
      ?failureNotice,
    ],
  );

  Widget _delivery(KeyDelivery one) => LineRow(
    title: one.type.label,
    detail: one.number,
    note: switch (one) {
      KeyDelivery(status: DeliveryStatus.sent) => 'وصل. ${formatMoment(one.at)}',
      KeyDelivery(status: DeliveryStatus.failed) => 'لم يصل: ${one.error}',
      KeyDelivery(:final error?, :final nextAt?) => '$error. نعيده ${formatMoment(nextAt)}',
      _ => 'ينتظر الإرسال',
    },
    mark: Dot(switch (one.status) {
      DeliveryStatus.sent => Tone.good,
      DeliveryStatus.failed => Tone.bad,
      _ => Tone.warn,
    }),
    aside: one.status == DeliveryStatus.waiting
        ? null
        : AppButton(
            'أعد إرساله',
            kind: ButtonKind.quiet,
            isSmall: true,
            onPressed: isBusy ? null : () => _resend(one),
          ),
  );

  Widget _request(KeyRequest one) => LineRow(
    title: '${one.method} ${one.path}',
    detail: one.note,
    note: [
      if (one.code case final code?) 'رُفض: $code' else 'قُبل',
      formatMoment(one.at),
    ].join('، '),
    mark: Dot(one.status < 400 ? Tone.good : Tone.bad),
  );
}
