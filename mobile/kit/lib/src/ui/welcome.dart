import 'package:material_ui/material_ui.dart';

import 'ground.dart';
import 'screen_parts.dart';
import 'theme.dart';

/// أول شاشة قبل الدخول: اسمنا على الأزرق، وتحته العمل في بطاقة، وزره أسفل الشاشة
class Welcome extends StatelessWidget {
  const Welcome({super.key, required this.text, required this.children, this.footer = const []});
  final String text;
  final List<Widget> children;
  final List<Widget> footer;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.palette.hero,
    bottomNavigationBar: footer.isEmpty ? null : ScreenFooter(footer, isBlue: true),
    body: SafeArea(
      bottom: false,
      child: SingleChildScrollView(
        child: ReadingColumn(
          padding: const EdgeInsets.fromLTRB(16, 64, 16, 24),
          child: Ground(
            isBlue: true,
            child: AutofillGroup(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 14,
                children: [
                  Semantics(
                    header: true,
                    child: Image.asset(
                      'images/wordmark-white.png',
                      package: 'dahab_kit',
                      height: 44,
                      semanticLabel: 'ذهب اكسبرس',
                    ),
                  ),
                  Text(
                    text,
                    textAlign: TextAlign.center,
                    style: Texts.body.copyWith(fontSize: 18, color: Palette.onHeroMuted),
                  ),
                  const SizedBox(height: 12),
                  ...children,
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
