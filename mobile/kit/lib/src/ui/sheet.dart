import 'package:material_ui/material_ui.dart';

import 'tabs.dart';
import 'theme.dart';

/// لوحة تصعد من الأسفل لاختيار واحد أو تأكيد، فوق لوحة المفاتيح، وتغطي التنقل
Future<T?> showSheet<T>(BuildContext context, {required String title, required Widget child}) =>
    showModalBottomSheet<T>(
      context: TabbedScreens.of(context)?.context ?? context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: context.palette.panel,
      shape: switch (context.shape.sheet) {
        final corners? => RoundedRectangleBorder(borderRadius: corners),
        null => null,
      },
      constraints: const BoxConstraints(maxWidth: 620),
      builder: (context) => SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          spacing: 14,
          children: [
            Semantics(header: true, child: Text(title, style: Texts.title)),
            child,
          ],
        ),
      ),
    );
