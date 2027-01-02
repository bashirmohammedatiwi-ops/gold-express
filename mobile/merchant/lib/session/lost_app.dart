import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// ضاع هاتفه أو تطبيقه. لا طريق من هنا إلى حسابه، بل حضوره بهويته
class LostApp extends StatelessWidget {
  const LostApp({super.key, required this.onBack, required this.linksApp});
  final VoidCallback onBack;

  /// false والرموز مطفأة: تكفيه كلمة مؤقتة جديدة
  final bool linksApp;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'نفعّله من جديد في الفرع',
    onBack: onBack,
    children: [
      AppCard.rows([
        const LineRow(
          mark: DiamondIcon(LucideIcons.mapPin),
          title: 'احضر بهويتك إلى فرعك',
          note: 'رقم الفرع مكتوب في عقدك',
        ),
        LineRow(
          mark: const DiamondIcon(LucideIcons.smartphone),
          title: linksApp ? 'تربط التطبيق على هاتفك الجديد' : 'تدخل من هاتفك الجديد بكلمة مؤقتة',
          note: linksApp ? 'وتوقّع ورقة' : 'وتوقّع ورقة، ويخرج حسابك من كل جهاز قبله',
        ),
        const LineRow(
          mark: DiamondIcon(LucideIcons.phone),
          title: 'نتصل بك ثم نوافق',
          note: 'على الرقم المكتوب في عقدك',
        ),
      ]),
      const Notice(
        'مالك محفوظ، ولا يخرج منه شيء حتى تكتمل الموافقة. طلباتك التي خرجت تكمل طريقها.',
        tone: Tone.good,
      ),
    ],
  );
}
