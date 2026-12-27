import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

const _iraq = '964';

Uri mapSearch(String query) =>
    Uri.https('www.google.com', '/maps/search/', {'api': '1', 'query': query});

Uri whatsAppChat(String phone, {String? text}) =>
    Uri.https('wa.me', '/$_iraq${phone.substring(1)}', text == null ? null : {'text': text});

/// ثلاث طرق إلى الزبون أو التاجر، بأيقونة فوق الاسم
class Reach extends StatelessWidget {
  const Reach({super.key, required this.phone, required this.map, required this.whatsApp});
  final String phone;

  /// غائبة: لا عنوان له عندنا
  final Uri? map;
  final Uri whatsApp;

  @override
  Widget build(BuildContext context) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        for (final way in [
          _Way(LucideIcons.phone, 'اتصال', Uri(scheme: 'tel', path: phone)),
          if (map case final map?) _Way(LucideIcons.mapPin, 'خريطة', map, isOutside: true),
          _Way(LucideIcons.messageCircle, 'واتساب', whatsApp, isOutside: true),
        ])
          Expanded(child: way),
      ],
    ),
  );
}

/// يفتح الاتصال على الرقم
class CallButton extends StatelessWidget {
  const CallButton(this.label, this.phone, {super.key, this.kind = ButtonKind.plain});
  final String label;
  final String phone;
  final ButtonKind kind;

  @override
  Widget build(BuildContext context) => AppButton(
    label,
    icon: LucideIcons.phone,
    kind: kind,
    onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
  );
}

class _Way extends StatelessWidget {
  const _Way(this.icon, this.label, this.to, {this.isOutside = false});
  final IconData icon;
  final String label;
  final Uri to;

  /// يُفتح في تطبيقه لا داخل تطبيقنا
  final bool isOutside;

  @override
  Widget build(BuildContext context) {
    final isBlue = Ground.of(context).isBlue;
    final color = isBlue ? Palette.onHero : context.palette.link;
    // في هاتف قصير تصير سطراً، ليبقى ما تحتها ظاهراً
    final isLow =
        MediaQuery.sizeOf(context).height < 700 &&
        MediaQuery.textScalerOf(context).scale(1) <= 1.15;
    return Material(
      color: isBlue ? Ground.veil : context.palette.tint,
      borderRadius: context.shape.control,
      clipBehavior: Clip.antiAlias,
      child: MergeSemantics(
        child: Semantics(
          button: true,
          child: InkWell(
            onTap: () => launchUrl(
              to,
              mode: isOutside ? LaunchMode.externalApplication : LaunchMode.platformDefault,
            ),
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: isLow ? 48 : 66),
              child: Flex(
                direction: isLow ? Axis.horizontal : Axis.vertical,
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: isLow ? 7 : 4,
                children: [
                  Icon(icon, size: 22, color: color),
                  Text(
                    label,
                    style: Texts.body.copyWith(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: color,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
