import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../scan/label_reader.dart';

/// تاجر لم يطلب مندوباً: أول ملصق يعرّف مكانه، ثم يُفتح كشفه
class FirstLabelScreen extends ConsumerWidget {
  const FirstLabelScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'امسح أول شحنة',
    subtitle: 'منها نعرف التاجر ومتجره',
    onBack: () => context.go('/merchants'),
    children: [
      LabelReader(
        mayWrite: true,
        hint: 'وجّه الكاميرا إلى خطوط ملصق واحد منها.',
        onRead: (code) async {
          final count = await ref.read(apiProvider).post('/handovers/by-label', {'code': code});
          if (!context.mounted) return '';
          final sync = ref.read(daySyncProvider.notifier);
          context.go('/merchants/counts/${count['id']}');
          await sync.now();
          return '';
        },
      ),
    ],
  );
}
