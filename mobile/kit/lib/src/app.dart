import 'package:material_ui/material_ui.dart';

import 'same_server.dart';
import 'training.dart';
import 'ui/feedback.dart';
import 'ui/theme.dart';
import 'up_to_date.dart';

/// غلاف التطبيقين: العربية من اليمين، والنهار والليل كما في الهاتف
class DahabApp extends StatelessWidget {
  const DahabApp({super.key, required this.title, required this.router, this.look = Look.cards});

  final String title;
  final RouterConfig<Object> router;
  final Look look;

  @override
  Widget build(BuildContext context) => MaterialApp.router(
    title: title,
    routerConfig: router,
    debugShowCheckedModeBanner: false,
    locale: const Locale('ar'),
    supportedLocales: const [Locale('ar')],
    localizationsDelegates: GlobalMaterialLocalizations.delegates,
    theme: themeOf(Brightness.light, look),
    darkTheme: themeOf(Brightness.dark, look),
    builder: (_, child) => ToastsStayBehind(
      moves: router.routerDelegate,
      child: SameServer(
        child: UpToDate(child: isTraining ? TrainingFrame(child: child!) : child!),
      ),
    ),
  );
}
