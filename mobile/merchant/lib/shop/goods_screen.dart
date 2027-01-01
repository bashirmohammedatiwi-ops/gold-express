import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../store/no_internet_yet.dart';
import 'shop_data.dart';

/// ما يبيعه. يحفظه مرة، ثم يختاره وهو يكتب الطلب فيُجمع ثمنه
class GoodsScreen extends ConsumerStatefulWidget {
  const GoodsScreen({super.key});

  @override
  ConsumerState<GoodsScreen> createState() => _GoodsScreenState();
}

class _GoodsScreenState extends ConsumerState<GoodsScreen> {
  /// أكثر منها لا تُقرأ بنظرة، فيظهر البحث
  static const _long = 12;
  String _q = '';

  Future<void> _edit(OwnGood? good) =>
      showSheet<void>(context, title: good?.name ?? 'بضاعة جديدة', child: _GoodForm(good));

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsCreate)) {
      return AppScreen(
        title: 'بضاعتي',
        onBack: () => context.go('/more'),
        children: const [Notice('البضاعة لمن يكتب الطلبات في حسابكم.')],
      );
    }
    final found = ref.watch(ownGoodsProvider);
    final all = found.value ?? const <OwnGood>[];
    return AppScreen(
      title: 'بضاعتي',
      subtitle: 'احفظها مرة، واخترها في كل طلب',
      onBack: () => context.go('/more'),
      onRefresh: () => ref.refresh(ownGoodsProvider.future),
      actions: [
        if (all.isNotEmpty && now.can(MemberPower.exportsDownload))
          const DownloadAction('my-goods'),
      ],
      below: all.length > _long
          ? SearchBox(hint: 'اسم البضاعة', onSearch: (text) => setState(() => _q = text))
          : null,
      footer: [
        AppButton(
          'أضف بضاعة',
          icon: LucideIcons.plus,
          kind: ButtonKind.gold,
          onPressed: found.hasValue ? () => _edit(null) : null,
        ),
      ],
      children: [
        if (ref.watch(openedFromProvider) case final since?)
          NoInternetYet(text: 'لا إنترنت الآن. هذه بضاعتك كما كانت $since.'),
        Loaded(
          found,
          onRetry: () => ref.invalidate(ownGoodsProvider),
          builder: (goods) {
            final words = foldArabic(_q.trim());
            final shown = goods.where((one) => foldArabic(one.name).contains(words));
            if (shown.isEmpty) {
              return Notice(
                goods.isEmpty
                    ? 'لا بضاعة محفوظة بعد. أضف ما تبيعه كل يوم بثمنه.'
                    : 'لا بضاعة بهذا الاسم.',
              );
            }
            return AppCard.rows([
              for (final good in shown)
                LineRow(
                  title: good.name,
                  note: good.isActive ? null : 'مخفية، لا تظهر في الطلب الجديد',
                  aside: Text(
                    good.price == null ? 'بلا ثمن' : formatNumber(good.price!),
                    style: Texts.strong,
                  ),
                  onTap: () => _edit(good),
                ),
            ]);
          },
        ),
      ],
    );
  }
}

/// المخفية تبقى في طلباتها القديمة، فلا حذف
class _GoodForm extends ConsumerStatefulWidget {
  const _GoodForm(this.good);
  final OwnGood? good;

  @override
  ConsumerState<_GoodForm> createState() => _GoodFormState();
}

class _GoodFormState extends ConsumerState<_GoodForm> with Submitting {
  late final _name = TextEditingController(text: widget.good?.name);
  late final _price = TextEditingController(
    text: switch (widget.good?.price) {
      final price? => formatNumber(price),
      null => '',
    },
  );
  late bool _isActive = widget.good?.isActive ?? true;

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final good = widget.good;
    final body = {'name': _name.text.trim(), 'price': int.tryParse(digitsOf(_price.text))};
    final api = ref.read(apiProvider);
    final isSaved = await submit(
      () => good == null
          ? api.post('/merchant-app/goods', body)
          : api.put('/merchant-app/goods/${good.id}', {...body, 'isActive': _isActive}),
    );
    if (!mounted || !isSaved) return;
    ref.invalidate(ownGoodsProvider);
    showToast(context, good == null ? 'أُضيفت ${_name.text.trim()}' : 'حُفظ التعديل');
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      if (failure?.fields.isEmpty ?? false) ?failureNotice,
      AppField(
        'اسمها',
        controller: _name,
        error: errorOf('name'),
        autofocus: widget.good == null,
        onChanged: (_) => setState(() {}),
      ),
      AppField(
        'ثمن القطعة، اختياري',
        controller: _price,
        kind: FieldKind.amount,
        error: errorOf('price'),
        hint: widget.good == null ? 'بلا أجرة التوصيل' : 'ما أضفته قبل الآن لا يتغير',
      ),
      if (widget.good != null)
        YesNoRow(
          'تظهر في الطلب الجديد',
          isOn: _isActive,
          onChange: isBusy ? null : (isOn) => setState(() => _isActive = isOn),
        ),
      AppButton(
        widget.good == null ? 'أضفها' : 'احفظ',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _name.text.trim().length < 2 ? null : _save,
      ),
    ],
  );
}
