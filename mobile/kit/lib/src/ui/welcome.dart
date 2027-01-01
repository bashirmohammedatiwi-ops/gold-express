import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'feedback.dart';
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
  Widget build(BuildContext context) {
    // ما دام يكتب فالمكان للحقول. لو بقي الاسم بفراغه لاختفت كلمة السر تحت لوحة المفاتيح
    final isTyping = MediaQuery.viewInsetsOf(context).bottom > 0;
    return Scaffold(
      backgroundColor: context.palette.hero,
      bottomNavigationBar: footer.isEmpty ? null : _footer(context),
      body: SafeArea(
        bottom: false,
        child: SingleChildScrollView(
          child: ReadingColumn(
            padding: EdgeInsets.fromLTRB(16, isTyping ? 12 : 64, 16, isTyping ? 12 : 24),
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
                    if (!isTyping) ...[
                      Text(
                        text,
                        textAlign: TextAlign.center,
                        style: Texts.body.copyWith(fontSize: 18, color: Palette.onHeroMuted),
                      ),
                      const SizedBox(height: 12),
                    ],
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

  /// ما دام يكتب يبقى زر العمل وحده فوق لوحة المفاتيح، ومكانه لا يرتفع فوقها وحده
  Widget _footer(BuildContext context) {
    final keyboard = MediaQuery.viewInsetsOf(context).bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: keyboard),
      child: ScreenFooter(keyboard > 0 ? [footer.first] : footer, isBlue: true),
    );
  }
}

/// قبل أن يُعرف من دخل: أزرق كبداية التطبيق وأول شاشة فيه، فلا تلمع بيضاء بينهما
class Opening extends StatelessWidget {
  const Opening(this.who, {super.key, required this.onRetry, this.ifFailed});
  final AsyncValue<Object?> who;
  final VoidCallback onRetry;

  /// ما يُقال مع الخطأ، كأن ما كتبه محفوظ في هاتفه
  final Widget? ifFailed;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: context.palette.hero,
    body: Center(
      child: Ground(
        isBlue: true,
        child: DefaultTextStyle.merge(
          style: const TextStyle(color: Palette.onHero),
          child: ProgressIndicatorTheme(
            data: const ProgressIndicatorThemeData(color: Palette.onHero),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Loaded(who, onRetry: onRetry, builder: (_) => const SizedBox.shrink()),
                if (ifFailed case final said? when who.hasError)
                  Padding(padding: const EdgeInsets.symmetric(horizontal: 24), child: said),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
