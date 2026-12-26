import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

/// ما يظهر مرة واحدة: المفتاح أو سر التوقيع. لا نحفظه كاملاً، فلا نستطيع عرضه ثانية
class SecretScreen extends StatelessWidget {
  const SecretScreen({
    super.key,
    required this.title,
    required this.secret,
    required this.use,
    required this.onDone,
    this.guideUrl,
  });

  final String title;
  final String secret;

  /// أين يضعه المبرمج
  final String use;
  final VoidCallback onDone;
  final String? guideUrl;

  Future<void> _copy(BuildContext context) async {
    await Clipboard.setData(ClipboardData(text: secret));
    if (context.mounted) showToast(context, 'نُسخ');
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    child: AppScreen(
      title: title,
      subtitle: 'يظهر الآن فقط',
      footer: [
        AppButton(
          'انسخه',
          icon: LucideIcons.copy,
          kind: ButtonKind.gold,
          onPressed: () => _copy(context),
        ),
        AppButton('حفظته', kind: ButtonKind.quiet, onPressed: onDone),
      ],
      children: [
        AppCard(
          children: [
            Text(secret, textDirection: TextDirection.ltr, style: Texts.strong),
            Text(use),
          ],
        ),
        const Notice(
          'انسخه الآن وضعه في سيرفرك. من يعرفه يعمل باسمك، فلا ترسله في مجموعة ولا تضعه في صفحة متجرك.',
          tone: Tone.warn,
        ),
        if (guideUrl case final guideUrl?) AppCard.rows([GuideRow(guideUrl)]),
      ],
    ),
  );
}

/// الإضافة تُركّب من حاسبة، فيرسل رابطها إلى نفسه
class ShopPluginRow extends StatelessWidget {
  const ShopPluginRow(this.guideUrl, {super.key});
  final String guideUrl;

  @override
  Widget build(BuildContext context) => LineRow(
    title: 'متجرك على WooCommerce؟',
    note: 'اربطه بنفسك بلا مبرمج. افتح الرابط من حاسبتك',
    mark: const Icon(LucideIcons.store),
    aside: const Icon(LucideIcons.share2, size: 21),
    onTap: () => SharePlus.instance.share(ShareParams(text: '$guideUrl#woocommerce')),
  );
}

/// رابط الدليل يرسله صاحب الحساب إلى من يربط نظامه
class GuideRow extends StatelessWidget {
  const GuideRow(this.url, {super.key});
  final String url;

  @override
  Widget build(BuildContext context) => LineRow(
    title: 'دليل المبرمج',
    note: 'أرسله إلى من يربط نظامك',
    mark: const Icon(LucideIcons.bookOpen),
    aside: const Icon(LucideIcons.share2, size: 21),
    onTap: () => SharePlus.instance.share(ShareParams(text: url)),
  );
}
