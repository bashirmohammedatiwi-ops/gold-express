import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../team/choices.dart';
import '../team/owner_code.dart';
import 'link_data.dart';
import 'secret_screen.dart';

const _icons = {
  KeyWork.store: LucideIcons.store,
  KeyWork.accounts: LucideIcons.wallet,
  KeyWork.view: LucideIcons.eye,
};

/// مفتاح جديد: اسمه، وتجريبي أو حقيقي، وعمله. وما يطلبه القليل مطوي تحتها
class NewKeyScreen extends ConsumerStatefulWidget {
  const NewKeyScreen({super.key});

  @override
  ConsumerState<NewKeyScreen> createState() => _NewKeyScreenState();
}

class _NewKeyScreenState extends ConsumerState<NewKeyScreen> with Submitting {
  final _name = TextEditingController();
  final _addresses = TextEditingController();
  KeyMode _mode = KeyMode.test;
  KeyWork _work = KeyWork.store;
  Set<KeyPower> _powers = {};
  bool _allStores = true;
  Set<int> _stores = {};
  NewKey? _made;

  @override
  void dispose() {
    _name.dispose();
    _addresses.dispose();
    super.dispose();
  }

  /// الرسائل مغلقة
  bool get _isLiveClosed => ref.watch(keysProvider).value?.canGoLive == false;
  bool get _isLive => _mode == KeyMode.live;

  /// الشحنة التجريبية لا تدخل كشفاً ولا يُطلب فيها مبلغ آخر
  List<KeyWork> get _works => [
    for (final work in _icons.keys)
      if (_isLive || work != KeyWork.accounts) work,
  ];
  List<KeyPower> get _openable => [
    for (final power in _work.optional)
      if (_isLive || power == KeyPower.feeRead) power,
  ];

  /// المال للحساب كله، لا لمتجر
  bool get _asksStores =>
      _work != KeyWork.accounts &&
      !_powers.contains(KeyPower.moneyUse) &&
      ref.read(nowProvider).stores.length > 1;
  bool get _isReady =>
      _name.text.trim().length > 1 && (!_asksStores || _allStores || _stores.isNotEmpty);

  void _choose({KeyMode? mode, KeyWork? work}) => setState(() {
    _mode = mode ?? _mode;
    _work = work ?? _work;
    if (!_works.contains(_work)) _work = KeyWork.store;
    _powers = _powers.intersection({..._openable});
  });

  Future<void> _create() => submit(
    () => saveWithCode(
      context,
      ref,
      why: 'مفتاح حقيقي: ${_name.text.trim()}',
      save: (code) async {
        final made = await ref.read(apiProvider).post(keysPath, {
          'name': _name.text,
          'mode': _mode.code,
          'work': _work.code,
          'powers': [for (final power in _powers) power.code],
          'storeIds': _asksStores && !_allStores ? [..._stores] : null,
          'addresses': _addresses.text
              .split(RegExp(r'\s+'))
              .where((one) => one.isNotEmpty)
              .toList(),
          'code': ?code,
        });
        if (mounted) setState(() => _made = NewKey.fromJson(made));
      },
    ),
  );

  void _finish(NewKey made) {
    ref.invalidate(keysProvider);
    context.go('/account/link/${made.key.id}');
  }

  @override
  Widget build(BuildContext context) {
    if (_made case final made?) {
      return SecretScreen(
        title: 'مفتاح ${made.key.name}',
        secret: made.secret,
        use: 'يرسله نظامك مع كل طلب إلينا.',
        guideUrl: ref.watch(keysProvider).value?.guideUrl,
        onDone: () => _finish(made),
      );
    }
    return AppScreen(
      title: 'مفتاح جديد',
      onBack: () => context.go('/account/link'),
      startsWithCard: false,
      footer: [
        AppButton(
          'أنشئ المفتاح',
          icon: LucideIcons.keyRound,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: _isReady ? _create : null,
        ),
      ],
      children: [
        AppField(
          'اسمه',
          controller: _name,
          error: errorOf('name'),
          hint: 'مثل: متجر الموقع',
          onChanged: (_) => setState(() => failure = null),
        ),
        if (_isLiveClosed)
          const Notice('الآن مفاتيح تجريبية فقط. الحقيقي يُفتح عندما تصل رموزنا إلى هاتفك.')
        else
          Row(
            spacing: 12,
            children: [
              for (final (mode, icon) in const [
                (KeyMode.test, LucideIcons.flaskConical),
                (KeyMode.live, LucideIcons.zap),
              ])
                Expanded(
                  child: BigChoice(
                    mode.label,
                    icon: icon,
                    isChosen: _mode == mode,
                    onTap: () => _choose(mode: mode),
                  ),
                ),
            ],
          ),
        Text(
          _isLive
              ? 'ينشئ شحنات يستلمها المندوب. نرسل رمزاً إلى هاتفك قبل إنشائه.'
              : 'ابدأ به. شحناته لا يراها أحد عندنا، ولا تدخل حسابك.',
        ),
        AppCard.rows([
          for (final work in _works)
            LineRow(
              title: work.label,
              note: work.text,
              mark: Icon(_icons[work], size: 26),
              // المكان محجوز، فلا يتحرك النص ولا يظهر سهم فتح
              aside: Icon(work == _work ? LucideIcons.check : null, color: context.palette.good),
              onTap: () => _choose(work: work),
            ),
        ]),
        Disclosure('إعدادات أخرى', children: [_more()]),
        ?failureNotice,
      ],
    );
  }

  Widget _more() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      if (_openable.isNotEmpty || _asksStores)
        AppCard.rows([
          for (final power in _openable)
            YesNoRow(
              power.label,
              isOn: _powers.contains(power),
              onChange: (isOn) => setState(
                () => _powers = isOn ? {..._powers, power} : _powers.difference({power}),
              ),
            ),
          if (_asksStores)
            YesNoRow(
              'كل المتاجر',
              note: 'والجديد منها أيضاً',
              isOn: _allStores,
              onChange: (isOn) => setState(() => _allStores = isOn),
            ),
        ]),
      if (_asksStores && !_allStores)
        StoreChoice(
          stores: ref.read(nowProvider).stores,
          chosen: _stores,
          onChanged: (stores) => setState(() => _stores = stores),
        ),
      AppField(
        'عناوين سيرفرك',
        controller: _addresses,
        kind: FieldKind.link,
        lines: 3,
        error: failure?.fields.entries
            .where((one) => one.key.startsWith('addresses'))
            .firstOrNull
            ?.value,
        hint: 'كل عنوان IP في سطر، ولا يعمل المفتاح من غيرها. اتركه فارغاً إذا لا تعرفها',
        onChanged: (_) => setState(() => failure = null),
      ),
    ],
  );
}
