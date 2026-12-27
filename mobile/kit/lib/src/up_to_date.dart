import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import 'api.dart';
import 'same_server.dart';
import 'ui/button.dart';
import 'ui/choice_tile.dart';
import 'ui/theme.dart';

/// نسخة لم تعد مقبولة تقف ومعها ما يفعله صاحبها، ونسخة يوجد أحدث منها تكمل وفوقها شريط
class UpToDate extends ConsumerStatefulWidget {
  const UpToDate({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<UpToDate> createState() => _UpToDateState();
}

class _UpToDateState extends ConsumerState<UpToDate> {
  bool _isLater = false;

  @override
  Widget build(BuildContext context) {
    final apps = ref.watch(serverProvider).value?['apps'] as Json?;
    final url = apps?['url'] as String?;
    if (ref.watch(tooOldProvider) || appBuild < (apps?['oldest'] as int? ?? 0)) {
      return _TooOldScreen(url: url);
    }
    if (_isLater || appBuild >= (apps?['newest'] as int? ?? 0)) return widget.child;
    return Column(
      children: [
        Expanded(child: widget.child),
        _NewerBar(url: url, onLater: () => setState(() => _isLater = true)),
      ],
    );
  }
}

/// المتصفح يأخذ الجديدة إذا فُتحت الصفحة من جديد، والهاتف يحتاج ملفها
bool _canGet(String? url) => kIsWeb || url != null;
Future<void> _get(String? url) => kIsWeb
    ? launchUrl(Uri.base, webOnlyWindowName: '_self')
    : launchUrl(Uri.parse(url!), mode: LaunchMode.externalApplication);

class _TooOldScreen extends StatelessWidget {
  const _TooOldScreen({required this.url});
  final String? url;

  @override
  Widget build(BuildContext context) => Material(
    color: context.palette.panel,
    child: SafeArea(
      child: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            spacing: 16,
            children: [
              const DiamondIcon(LucideIcons.download),
              const Text('حدّث التطبيق لتكمل', style: Texts.title, textAlign: TextAlign.center),
              const Text(
                kIsWeb
                    ? 'هذه الصفحة مفتوحة منذ مدة، وتغيّر النظام بعدها.'
                    : 'هذه نسخة قديمة. ثبّت الجديدة فوقها ولا تحذف التطبيق: '
                          'ما سجّلته بلا إنترنت محفوظ في هاتفك ويُرسل بعد التحديث.',
                style: Texts.body,
                textAlign: TextAlign.center,
              ),
              if (_canGet(url))
                AppButton(
                  kIsWeb ? 'افتح الجديدة' : 'نزّل النسخة الجديدة',
                  kind: ButtonKind.gold,
                  onPressed: () => _get(url),
                )
              else
                const Text(
                  'اطلب النسخة الجديدة من فرعك.',
                  style: Texts.strong,
                  textAlign: TextAlign.center,
                ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _NewerBar extends StatelessWidget {
  const _NewerBar({required this.url, required this.onLater});
  final String? url;
  final VoidCallback onLater;

  @override
  Widget build(BuildContext context) => Material(
    color: context.palette.panel,
    child: SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
        child: Row(
          children: [
            const Expanded(child: Text('توجد نسخة أحدث من التطبيق', style: Texts.small)),
            if (_canGet(url)) TextButton(onPressed: () => _get(url), child: const Text('حدّث')),
            TextButton(onPressed: onLater, child: const Text('لاحقاً')),
          ],
        ),
      ),
    ),
  );
}
