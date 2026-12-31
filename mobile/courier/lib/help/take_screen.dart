import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';

/// يمسح شحنات زميله أمامه. كل مسحة تنقل واحدة إلى عهدته هو
class TakeScreen extends ConsumerStatefulWidget {
  const TakeScreen({super.key, this.back = '/help'});

  /// من أين فتحها: المساعدة، أو قائمة من يعمل معه
  final String back;

  @override
  ConsumerState<TakeScreen> createState() => _TakeScreenState();
}

class _TakeScreenState extends ConsumerState<TakeScreen> {
  int _taken = 0;

  Future<String> _take(String code) async {
    final taken = await ref.read(apiProvider).post('/courier-app/taken-over', {'code': code});
    if (!mounted) return '';
    setState(() => _taken++);
    await ref.read(daySyncProvider.notifier).now();
    final NamedStop(:number, :recipientName) = NamedStop.fromJson(taken);
    return 'صارت معك: ${recipientName ?? number}';
  }

  Future<String> _whose(String code) async {
    final WithColleague(:number, :recipientName, :areaName, :holderName) = WithColleague.fromJson(
      await ref.read(apiProvider).post('/courier-app/with-colleague', {'code': code}),
    );
    return [
      recipientName ?? number,
      ?areaName,
      if (holderName != null) 'مع $holderName',
    ].join('، ');
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'آخذ شحنات زميل',
    subtitle: 'امسحها وزميلك أمامك',
    isBlue: true,
    onBack: () => context.go(widget.back),
    footer: [
      AppButton(
        _taken == 0 ? 'رجوع' : 'انتهيت، إلى دربي',
        kind: _taken == 0 ? ButtonKind.plain : ButtonKind.gold,
        onPressed: () => context.go(_taken == 0 ? widget.back : '/day'),
      ),
    ],
    children: [
      BigCount(_taken, 'أخذتها منه'),
      LabelReader(
        hint: 'امسح ملصق كل شحنة وزميلك أمامك. تصير بعهدتك من المسحة نفسها.',
        mayWrite: true,
        onRead: _take,
        onWritten: _whose,
      ),
    ],
  );
}
