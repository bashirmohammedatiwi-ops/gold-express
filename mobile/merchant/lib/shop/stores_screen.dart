import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'shop_data.dart';

/// متاجره في الحساب الواحد. يفتحها بنفسه في فرعه، ولكل متجر اسمه على ملصقه وعنوان يأتيه المندوب
class StoresScreen extends ConsumerStatefulWidget {
  const StoresScreen({super.key});

  @override
  ConsumerState<StoresScreen> createState() => _StoresScreenState();
}

class _StoresScreenState extends ConsumerState<StoresScreen> {
  List<String> _keysToFix = const [];

  Future<void> _edit(OwnStore? store, {required bool isSecond}) async {
    final keys = await showSheet<List<String>>(
      context,
      title: store?.name ?? 'متجر جديد',
      child: _StoreForm(store, isSecond: isSecond),
    );
    if (keys != null && mounted) setState(() => _keysToFix = keys);
  }

  @override
  Widget build(BuildContext context) {
    if (!ref.watch(nowProvider).can(MemberPower.accountOwn)) {
      return AppScreen(
        title: 'متاجري',
        onBack: () => context.go('/more'),
        children: const [Notice('المتاجر يفتحها ويغيّرها صاحب الحساب.')],
      );
    }
    final found = ref.watch(ownStoresProvider);
    return AppScreen(
      title: 'متاجري',
      onBack: () => context.go('/more'),
      onRefresh: () => ref.refresh(ownStoresProvider.future),
      footer: [
        AppButton(
          'أضف متجراً',
          icon: LucideIcons.plus,
          kind: ButtonKind.gold,
          onPressed: switch (found.value) {
            final stores? => () => _edit(null, isSecond: stores.isEmpty),
            null => null,
          },
        ),
      ],
      children: [
        if (_keysToFix.isNotEmpty)
          Notice(
            'صار لك أكثر من متجر. اطلب من مبرمجك أن يكتب المتجر في كل طلب يرسله بهذه المفاتيح: ${_keysToFix.join('، ')}',
            tone: Tone.warn,
          ),
        Loaded(
          found,
          onRetry: () => ref.invalidate(ownStoresProvider),
          builder: (stores) => stores.isEmpty
              ? const Notice(
                  'حسابك متجر واحد. إذا كان لك متجر آخر فأضفه هنا، وتبقى أسعارك وفرعك كما هي.',
                )
              : AppCard.rows([
                  for (final store in stores)
                    LineRow(
                      title: store.name,
                      note: [
                        if (!store.isActive) 'متوقف',
                        store.address ?? 'بلا عنوان',
                        store.branchName,
                      ].join('، '),
                      mark: const DiamondIcon(LucideIcons.store),
                      onTap: () => _edit(store, isSecond: false),
                    ),
                ]),
        ),
      ],
    );
  }
}

/// يرجع بالمفاتيح التي صار عليها أن تقول لأي متجر
class _StoreForm extends ConsumerStatefulWidget {
  const _StoreForm(this.store, {required this.isSecond});
  final OwnStore? store;

  /// حسابه نفسه كان المتجر، فيصير له اسم بين متاجره
  final bool isSecond;

  @override
  ConsumerState<_StoreForm> createState() => _StoreFormState();
}

class _StoreFormState extends ConsumerState<_StoreForm> with Submitting {
  late final _name = TextEditingController(text: widget.store?.name);
  late final _address = TextEditingController(text: widget.store?.address);
  late bool _isActive = widget.store?.isActive ?? true;

  @override
  void dispose() {
    _name.dispose();
    _address.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final store = widget.store;
    final address = _address.text.trim();
    final body = {'name': _name.text.trim(), 'address': address.isEmpty ? null : address};
    final api = ref.read(apiProvider);
    var keys = const <String>[];
    final isSaved = await submit(() async {
      if (store == null) {
        keys = OwnStoreAdded.fromJson(await api.post('/merchant-app/stores', body)).keysToFix;
      } else {
        await api.putList('/merchant-app/stores/${store.id}', {...body, 'isActive': _isActive});
      }
    });
    if (!mounted || !isSaved) return;
    ref
      ..invalidate(ownStoresProvider)
      // يُسأل عن المتجر في الطلب الجديد والتصفية من الآن
      ..invalidate(meProvider);
    showToast(context, store == null ? 'أُضيف المتجر' : 'حُفظ التعديل');
    Navigator.pop(context, keys);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      if (failure?.fields.isEmpty ?? false) ?failureNotice,
      if (widget.store == null)
        const Text(
          'في فرعك نفسه وبأسعارك نفسها. لمتجر في محافظة أخرى راسلنا من «المساعدة».',
          style: Texts.body,
        ),
      AppField(
        'اسمه',
        controller: _name,
        error: errorOf('name'),
        hint: 'يُكتب على الملصق ويقرؤه الزبون',
        onChanged: (_) => setState(() {}),
      ),
      AppField(
        'عنوانه',
        controller: _address,
        error: errorOf('address'),
        hint: 'يأتي إليه المندوب',
      ),
      if (widget.isSecond)
        const Notice('يصير حسابك متجرين: الأول باسم حسابك وفيه كل طلباتك حتى الآن، والثاني هذا.'),
      if (widget.store != null)
        YesNoRow(
          'يعمل الآن، وتُضاف له طلبات',
          isOn: _isActive,
          onChange: isBusy ? null : (isOn) => setState(() => _isActive = isOn),
        ),
      AppButton(
        widget.store == null ? 'أضفه' : 'احفظ',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _name.text.trim().length < 2 ? null : _save,
      ),
    ],
  );
}
