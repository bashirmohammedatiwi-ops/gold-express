import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'link_data.dart';
import 'replace_sheet.dart';
import 'secret_screen.dart';

extension WebhookTone on WebhookState {
  Tone get tone => switch (this) {
    WebhookState.works => Tone.good,
    WebhookState.down => Tone.warn,
    WebhookState.paused => Tone.bad,
    _ => Tone.neutral,
  };
}

/// أين يصل نظامه كل تغيير، وهل يستقبله الآن
class WebhookScreen extends ConsumerStatefulWidget {
  const WebhookScreen(this.keyId, {super.key});
  final int keyId;

  @override
  ConsumerState<WebhookScreen> createState() => _WebhookScreenState();
}

class _WebhookScreenState extends ConsumerState<WebhookScreen> with Submitting {
  final _url = TextEditingController();

  /// سر التوقيع يظهر مرة واحدة
  String? _secret;

  @override
  void initState() {
    super.initState();
    ref.listenManual(webhookProvider(widget.keyId), (before, now) {
      final saved = now.value?.url ?? '';
      // العنوان المحفوظ يملأ الخانة، ولا يمحو ما يكتبه الآن
      if (_url.text == (before?.value?.url ?? '')) _url.text = saved;
    }, fireImmediately: true);
  }

  @override
  void dispose() {
    _url.dispose();
    super.dispose();
  }

  String _path(String step) => keyPath(widget.keyId, 'webhook/$step');

  void _refresh() => ref.invalidate(webhookProvider(widget.keyId));

  Future<void> _step(String step, String said) async {
    final isDone = await submit(() => ref.read(apiProvider).post(_path(step)));
    if (!isDone || !mounted) return;
    _refresh();
    showToast(context, said);
  }

  Future<void> _save() => submit(() async {
    final saved = WebhookSecret.fromJson(
      await ref.read(apiProvider).put(keyPath(widget.keyId, 'webhook'), {'url': _url.text.trim()}),
    );
    if (!mounted) return;
    _refresh();
    setState(() => _secret = saved.secret);
  });

  Future<void> _replaceSecret() async {
    final isExposed = await askIfExposed(context, what: 'السر');
    if (isExposed == null || !mounted) return;
    await submit(() async {
      final made = WebhookSecret.fromJson(
        await ref.read(apiProvider).post(_path('secret'), {'isExposed': isExposed}),
      );
      if (!mounted) return;
      _refresh();
      setState(() => _secret = made.secret);
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_secret case final secret?) {
      return SecretScreen(
        title: 'سر التوقيع',
        secret: secret,
        use: 'يتأكد به نظامك أن الإشعار منا. طريقته في دليل المبرمج.',
        onDone: () => setState(() => _secret = null),
      );
    }
    final found = ref.watch(webhookProvider(widget.keyId));
    return AppScreen(
      title: 'الإشعارات',
      subtitle: 'يصل سيرفرك كل تغيير لحظة حدوثه',
      onBack: () => context.go('/account/link/${widget.keyId}'),
      onRefresh: () => ref.refresh(webhookProvider(widget.keyId).future),
      footer: [
        ?failureNotice,
        if (found.hasValue)
          ListenableBuilder(listenable: _url, builder: (context, _) => _main(found.value)),
      ],
      children: [
        Loaded(
          found,
          onRetry: _refresh,
          builder: (webhook) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              if (webhook != null) AppCard.rows([_state(webhook)]),
              AppField(
                'العنوان من مبرمجك',
                controller: _url,
                kind: FieldKind.link,
                error: errorOf('url'),
                hint: 'يبدأ بـhttps',
                onSubmitted: _save,
              ),
              if (webhook != null) AppCard.rows(_rows(webhook)),
            ],
          ),
        ),
      ],
    );
  }

  /// يحفظ ما كتبه، وإذا لم يغير شيئاً يجرب المحفوظ
  Widget _main(Webhook? webhook) {
    final typed = _url.text.trim();
    if (webhook == null || typed != webhook.url) {
      return AppButton('احفظ', isBusy: isBusy, onPressed: typed.isEmpty ? null : _save);
    }
    return webhook.state == WebhookState.paused
        ? AppButton(
            'أعد الإشعارات',
            icon: LucideIcons.play,
            isBusy: isBusy,
            onPressed: () => _step('resume', 'نرسل الآن كل ما فاته'),
          )
        : AppButton(
            'جرّب الوصول',
            icon: LucideIcons.send,
            isBusy: isBusy,
            onPressed: () => _step('ping', 'أرسلنا تجربة، وتظهر في السجل'),
          );
  }

  Widget _state(Webhook webhook) => LineRow(
    title: webhook.state.label,
    note: switch (webhook) {
      Webhook(:final failingSince?) =>
        'منذ ${formatMoment(failingSince)}، وينتظر ${webhook.waiting}',
      Webhook(:final lastOkAt?) => 'آخر ما وصل: ${formatMoment(lastOkAt)}',
      _ => null,
    },
    mark: Dot(webhook.state.tone),
  );

  List<Widget> _rows(Webhook webhook) => [
    LineRow(
      title: 'سر جديد للتوقيع',
      note: switch (webhook.oldSecretUntil) {
        final until? => 'القديم يعمل معه حتى ${formatMoment(until)}',
        null => 'يوقّع به كل إشعار بعده',
      },
      mark: const DiamondIcon(LucideIcons.keyRound),
      onTap: isBusy ? null : _replaceSecret,
    ),
    LineRow(
      title: 'أوقف الإشعارات',
      note: 'ويُحذف العنوان وما ينتظر',
      mark: const DiamondIcon(LucideIcons.ban, tone: Tone.bad),
      onTap: isBusy ? null : () => _step('remove', 'توقفت الإشعارات'),
    ),
  ];
}
