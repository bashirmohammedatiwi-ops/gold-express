import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'link_data.dart';
import 'partner_cards.dart';
import 'secret_screen.dart';

/// أنظمة التاجر التي تعمل معنا وحدها، ولكل واحد مفتاحه
class KeysScreen extends ConsumerWidget {
  const KeysScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final list = ref.watch(keysProvider);
    return AppScreen(
      title: 'الربط مع أنظمتك',
      subtitle: 'متجرك يرسل الشحنات وحده',
      onBack: () => context.go('/account'),
      onRefresh: () => ref.refresh(keysProvider.future),
      footer: [
        AppButton(
          'مفتاح جديد',
          icon: LucideIcons.keyRound,
          kind: ButtonKind.gold,
          onPressed: () => context.go('/account/link/new'),
        ),
      ],
      children: [
        Loaded(
          list,
          onRetry: () => ref.invalidate(keysProvider),
          builder: (list) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              for (final ask in list.asks) PartnerAskCard(ask, key: ValueKey(ask.id)),
              if (list.keys.isEmpty)
                const _HowItStarts()
              else
                AppCard.rows([for (final key in list.keys) KeyRow(key)]),
              AppCard.rows([ShopPluginRow(list.guideUrl), GuideRow(list.guideUrl)]),
            ],
          ),
        ),
      ],
    );
  }
}

class _HowItStarts extends StatelessWidget {
  const _HowItStarts();

  @override
  Widget build(BuildContext context) => const AppCard(
    children: [
      Text('كيف تبدأ؟', style: Texts.title),
      Text('1. أنشئ مفتاحاً تجريبياً. شحناته لا يراها أحد عندنا.'),
      Text('2. أرسله مع الدليل إلى مبرمجك.'),
      Text('3. عندما تنجح التجربة أنشئ المفتاح الحقيقي.'),
    ],
  );
}

class KeyRow extends StatelessWidget {
  const KeyRow(this.item, {super.key});
  final MerchantKey item;

  @override
  Widget build(BuildContext context) {
    final (tone, state) = stateOfKey(item);
    return LineRow(
      title: item.name,
      detail: item.isPartner ? 'شريك يعمل باسمك' : '${item.mode.label}، ${item.work.label}',
      note: state,
      mark: Dot(tone),
      onTap: () => context.go('/account/link/${item.id}'),
    );
  }
}
