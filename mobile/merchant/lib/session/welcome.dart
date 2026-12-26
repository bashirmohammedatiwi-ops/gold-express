import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// شكل شاشات ما قبل الدخول: الاسم فوق الأزرق، والعمل في بطاقة
class Welcome extends StatelessWidget {
  const Welcome({super.key, required this.title, required this.text, required this.children});
  final String title;
  final String text;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SingleChildScrollView(
      child: Column(
        children: [
          Container(
            width: double.infinity,
            color: context.palette.hero,
            padding: EdgeInsets.fromLTRB(24, 44 + MediaQuery.paddingOf(context).top, 24, 78),
            child: Column(
              children: [
                Image.asset(
                  'images/wordmark-white.png',
                  package: 'dahab_kit',
                  height: 38,
                  semanticLabel: 'ذهب اكسبرس',
                ),
                const SizedBox(height: 30),
                Semantics(
                  header: true,
                  child: Text(title, style: Texts.title.copyWith(color: Palette.onHero)),
                ),
                const SizedBox(height: 4),
                Text(
                  text,
                  textAlign: TextAlign.center,
                  style: Texts.body.copyWith(color: Palette.onHeroMuted),
                ),
              ],
            ),
          ),
          Transform.translate(
            offset: const Offset(0, -46),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 18),
                child: AutofillGroup(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 14,
                    children: children,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}
