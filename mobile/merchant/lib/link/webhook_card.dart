import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'link_data.dart';
import 'replace_sheet.dart';

/// أين يصل نظامه كل تغيير، وهل يستقبله الآن
class WebhookCard extends ConsumerStatefulWidget {
  const WebhookCard(this.keyId, {super.key, required this.onSecret});
  final int keyId;

  /// سر التوقيع يظهر مرة واحدة
  final ValueChanged<String> onSecret;

  @override
  ConsumerState<WebhookCard> createState() => _WebhookCardState();
}

class _WebhookCardState extends ConsumerState<WebhookCard> with Submitting {
  String _path(String step) => keyPath(widget.keyId, 'webhook/$step');

  void _refresh() => ref.invalidate(webhookProvider(widget.keyId));

  Future<void> _step(String step, String said) async {
    final isDone = await submit(() => ref.read(apiProvider).post(_path(step)));
    if (!isDone || !mounted) return;
    _refresh();
    showToast(context, said);
  }

  Future<void> _editAddress(Webhook? now) async {
    final saved = await showSheet<WebhookSecret>(
      context,
      title: 'عنوان الإشعارات',
      child: _AddressForm(keyId: widget.keyId, now: now?.url ?? ''),
    );
    if (saved == null || !mounted) return;
    _refresh();
    if (saved.secret case final secret?) widget.onSecret(secret);
  }

  Future<void> _replaceSecret() async {
    final isExposed = await askIfExposed(context, what: 'السر');
    if (isExposed == null || !mounted) return;
    await submit(() async {
      final made = await ref.read(apiProvider).post(_path('secret'), {'isExposed': isExposed});
      if (!mounted) return;
      _refresh();
      widget.onSecret(WebhookSecret.fromJson(made).secret!);
    });
  }

  @override
  Widget build(BuildContext context) => Loaded(
    ref.watch(webhookProvider(widget.keyId)),
    onRetry: _refresh,
    builder: (webhook) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows(webhook == null ? [_none()] : _rows(webhook)),
        ?failureNotice,
      ],
    ),
  );

  Widget _none() => LineRow(
    title: 'أضف عنوان الإشعارات',
    note: 'يصل سيرفرك كل تغيير في الشحنة لحظة حدوثه',
    mark: const Icon(LucideIcons.webhook),
    onTap: () => _editAddress(null),
  );

  List<Widget> _rows(Webhook webhook) => [
    LineRow(
      label: 'الإشعارات',
      title: webhook.state.label,
      note: switch (webhook) {
        Webhook(:final failingSince?) =>
          'منذ ${formatMoment(failingSince)}، وينتظر ${webhook.waiting}',
        Webhook(:final lastOkAt?) => 'آخر ما وصل: ${formatMoment(lastOkAt)}',
        _ => null,
      },
      mark: Dot(switch (webhook.state) {
        WebhookState.works => Tone.good,
        WebhookState.down => Tone.warn,
        WebhookState.paused => Tone.bad,
        _ => Tone.neutral,
      }),
      aside: webhook.state == WebhookState.paused
          ? _small('أعده', () => _step('resume', 'نرسل الآن كل ما فاته'))
          : _small('جرّب الوصول', () => _step('ping', 'أرسلنا تجربة، وتظهر في السجل')),
    ),
    LineRow(
      label: 'العنوان',
      title: webhook.url,
      aside: const Icon(LucideIcons.pencil, size: 21),
      onTap: () => _editAddress(webhook),
    ),
    LineRow(
      title: 'سر جديد للتوقيع',
      note: switch (webhook.oldSecretUntil) {
        final until? => 'القديم يعمل معه حتى ${formatMoment(until)}',
        null => 'يوقّع به كل إشعار بعده',
      },
      onTap: isBusy ? null : _replaceSecret,
    ),
    LineRow(
      title: 'أوقف الإشعارات',
      note: 'ويُحذف العنوان وما ينتظر',
      onTap: isBusy ? null : () => _step('remove', 'توقفت الإشعارات'),
    ),
  ];

  Widget _small(String label, VoidCallback onPressed) =>
      AppButton(label, kind: ButtonKind.quiet, isSmall: true, isBusy: isBusy, onPressed: onPressed);
}

class _AddressForm extends ConsumerStatefulWidget {
  const _AddressForm({required this.keyId, required this.now});
  final int keyId;
  final String now;

  @override
  ConsumerState<_AddressForm> createState() => _AddressFormState();
}

class _AddressFormState extends ConsumerState<_AddressForm> with Submitting {
  late final _url = TextEditingController(text: widget.now);

  @override
  void dispose() {
    _url.dispose();
    super.dispose();
  }

  Future<void> _save() => submit(() async {
    final saved = await ref.read(apiProvider).put(keyPath(widget.keyId, 'webhook'), {
      'url': _url.text.trim(),
    });
    if (mounted) Navigator.pop(context, WebhookSecret.fromJson(saved));
  });

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      AppField(
        'العنوان من مبرمجك',
        controller: _url,
        kind: FieldKind.link,
        autofocus: true,
        error: errorOf('url'),
        hint: 'يبدأ بـhttps',
        onSubmitted: _save,
      ),
      ?failureNotice,
      AppButton('احفظ', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _save),
    ],
  );
}
