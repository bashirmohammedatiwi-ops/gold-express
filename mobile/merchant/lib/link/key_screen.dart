import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../team/owner_code.dart';
import 'link_data.dart';
import 'partner_cards.dart';
import 'replace_sheet.dart';
import 'secret_screen.dart';
import 'webhook_screen.dart';

class KeyScreen extends ConsumerWidget {
  const KeyScreen(this.id, {super.key});
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(keysProvider);
    final key = list.value?.keys.where((one) => one.id == id).firstOrNull;
    if (key != null && key.isPartner) return PartnerScreen(key);
    if (key != null) return _KeyFile(key, guideUrl: list.value!.guideUrl);
    return AppScreen(
      title: 'مفتاح',
      onBack: () => context.go('/account/link'),
      children: [
        Loaded(
          list,
          onRetry: () => ref.invalidate(keysProvider),
          builder: (_) => const AppCard(children: [Text('هذا المفتاح متوقف.')]),
        ),
      ],
    );
  }
}

/// ما ينتظر أن ينسخه صاحبه قبل أن يعود إلى المفتاح
typedef _Secret = ({String value, String use});

class _KeyFile extends ConsumerStatefulWidget {
  const _KeyFile(this.item, {required this.guideUrl});
  final MerchantKey item;
  final String guideUrl;

  @override
  ConsumerState<_KeyFile> createState() => _KeyFileState();
}

class _KeyFileState extends ConsumerState<_KeyFile> with Submitting {
  _Secret? _secret;

  /// رقم آخر شحنة أنشأها «جرّب الآن»
  String? _tried;

  MerchantKey get _item => widget.item;
  String _path(String step) => keyPath(_item.id, step);

  Future<void> _try() => submit(() async {
    final made = await ref.read(apiProvider).post(_path('try'));
    ref.invalidate(keyLogProvider(_item.id));
    if (mounted) setState(() => _tried = made['number'] as String);
  });

  Future<void> _resume() async {
    if (await submit(() => ref.read(apiProvider).post(_path('resume')))) {
      ref.invalidate(keysProvider);
    }
  }

  Future<void> _replace() async {
    final isExposed = await askIfExposed(context, what: 'المفتاح');
    if (isExposed == null || !mounted) return;
    await submit(() => _saveNew(isExposed: isExposed));
  }

  Future<void> _saveNew({required bool isExposed}) => saveWithCode(
    context,
    ref,
    why: 'تبدّل مفتاح ${_item.name}',
    save: (code) async {
      final made = NewKey.fromJson(
        await ref.read(apiProvider).post(_path('replace'), {'code': ?code, 'isExposed': isExposed}),
      );
      ref.invalidate(keysProvider);
      if (!mounted) return;
      setState(
        () => _secret = (
          value: made.secret,
          use: isExposed
              ? 'ضعه في نظامك الآن. القديم انتهى، ونظامك متوقف حتى تضعه.'
              : 'ضعه في نظامك مكان القديم. القديم يعمل معه 24 ساعة ثم ينتهي وحده.',
        ),
      );
    },
  );

  Future<void> _endOld() async {
    if (await submit(() => ref.read(apiProvider).post(_path('end-old')))) {
      ref.invalidate(keysProvider);
    }
  }

  Future<void> _stop() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'توقف مفتاح ${_item.name}؟',
      child: const _StopQuestion(),
    );
    if (isSure != true) return;
    if (!await submit(() => ref.read(apiProvider).post(_path('stop'))) || !mounted) return;
    ref.invalidate(keysProvider);
    showToast(context, 'توقف المفتاح');
    context.go('/account/link');
  }

  @override
  Widget build(BuildContext context) {
    if (_secret case final secret?) {
      return SecretScreen(
        title: 'المفتاح الجديد',
        secret: secret.value,
        use: secret.use,
        onDone: () => setState(() => _secret = null),
      );
    }
    // تجربة سبقت هذا العنوان لم يصله منها شيء
    ref.listen(webhookProvider(_item.id), (before, now) {
      if (before?.value?.url != now.value?.url) setState(() => _tried = null);
    });
    final webhook = ref.watch(webhookProvider(_item.id)).value;
    final isPaused = _item.pausedAt != null;
    return AppScreen(
      title: _item.name,
      subtitle: '${_item.mode.label}، ينتهي بـ${_item.tail}',
      onBack: () => context.go('/account/link'),
      onRefresh: () => Future.wait([
        ref.refresh(keysProvider.future),
        ref.refresh(webhookProvider(_item.id).future),
      ]),
      footer: [
        if (isPaused)
          AppButton('أعده للعمل', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _resume)
        else if (_item.mode == KeyMode.test)
          AppButton(
            'جرّب الآن',
            icon: LucideIcons.play,
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: _try,
          ),
      ],
      children: [
        if (isPaused)
          const Notice(
            'أرسل أكثر من المعتاد بكثير، فأوقفناه حتى تتأكد. إذا لم تكن أنت، بدّله واختر «عرفه غيري»، أو أوقفه.',
            tone: Tone.bad,
          ),
        if (_tried case final number?) _Tried(number, keyId: _item.id, hasAddress: webhook != null),
        _about(),
        ?failureNotice,
        AppCard.rows([
          _webhook(webhook),
          if (_item.work == KeyWork.store)
            LineRow(
              title: 'نظامك لا يعرف واجهتنا؟',
              note: 'خذ رابطاً يرسل إليه طلباته، بلا مبرمج',
              mark: const DiamondIcon(LucideIcons.link),
              onTap: () => context.go('/account/link/${_item.id}/intake'),
            ),
          LineRow(
            title: 'السجل',
            note: 'ما أرسله نظامك وما أرسلناه إليه',
            mark: const DiamondIcon(LucideIcons.history),
            onTap: () => context.go('/account/link/${_item.id}/log'),
          ),
          LineRow(
            title: 'بدّل المفتاح',
            note: 'بمفتاح جديد له العمل نفسه',
            mark: const DiamondIcon(LucideIcons.refreshCw),
            onTap: isBusy ? null : _replace,
          ),
          GuideRow(widget.guideUrl),
        ]),
        AppButton(
          'أوقفه نهائياً',
          icon: LucideIcons.ban,
          kind: ButtonKind.danger,
          onPressed: isBusy ? null : _stop,
        ),
      ],
    );
  }

  Widget _about() {
    final (tone, state) = stateOfKey(_item);
    return AppCard.rows([
      LineRow(
        title: state,
        note: switch (_item.oldWorksUntil) {
          final until? => 'المفتاح القديم يعمل حتى ${formatMoment(until)}',
          null => null,
        },
        mark: Dot(tone),
        aside: _item.oldWorksUntil == null
            ? null
            : AppButton(
                'أنهِ القديم',
                kind: ButtonKind.quiet,
                isSmall: true,
                isBusy: isBusy,
                onPressed: _endOld,
              ),
      ),
      LineRow(
        label: 'عمله',
        title: _item.work.label,
        note: [
          inOrderWords(_item.work.text),
          for (final power in _item.powers)
            if (_item.work.optional.contains(power)) power.label,
        ].join('، '),
      ),
      if (_item.stores case final stores?)
        LineRow(label: 'المتاجر', title: stores.map((store) => store.name).join('، ')),
      if (_item.addresses.isNotEmpty)
        LineRow(label: 'يعمل من هذه العناوين فقط', title: _item.addresses.join('، ')),
    ]);
  }

  Widget _webhook(Webhook? webhook) => LineRow(
    title: webhook == null ? 'أضف عنوان الإشعارات' : 'الإشعارات',
    note: webhook?.state.label ?? 'يصل سيرفرك كل تغيير لحظة حدوثه',
    mark: DiamondIcon(LucideIcons.webhook, tone: webhook?.state.tone ?? Tone.warn),
    onTap: () => context.go('/account/link/${_item.id}/webhook'),
  );
}

/// ما فعلته «جرّب الآن»، وأين يُرى أثره
class _Tried extends StatelessWidget {
  const _Tried(this.number, {required this.keyId, required this.hasAddress});
  final String number;
  final int keyId;
  final bool hasAddress;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      tone: CardTone.good,
      children: [
        const Text('وصل الطلب التجريبي', style: Texts.title),
        Text(number, textDirection: TextDirection.ltr, textAlign: TextAlign.right),
        Text(
          hasAddress
              ? 'أرسلنا إلى سيرفرك كل خطوة منها. انظر في السجل هل وصلت.'
              : 'مرت بكل خطواتها. أضف عنوان الإشعارات ثم جرّب ثانية، فتصل سيرفرك كل خطوة.',
        ),
        if (hasAddress)
          AppButton(
            'افتح السجل',
            kind: ButtonKind.plain,
            isSmall: true,
            onPressed: () => context.go('/account/link/$keyId/log'),
          ),
      ],
    );
  }
}

class _StopQuestion extends StatelessWidget {
  const _StopQuestion();

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      const Text('يتوقف نظامك عن العمل معنا الآن، ولا يعود هذا المفتاح. طلباته تكمل طريقها.'),
      AppButton(
        'أوقفه',
        icon: LucideIcons.ban,
        kind: ButtonKind.danger,
        onPressed: () => Navigator.pop(context, true),
      ),
      AppButton('رجوع', kind: ButtonKind.plain, onPressed: () => Navigator.pop(context, false)),
    ],
  );
}
