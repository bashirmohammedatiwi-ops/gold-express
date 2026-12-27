import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/current_stop.dart';
import '../day/day_sync.dart';
import '../day/work_day.dart';

/// أي ملصق: زبون في قائمته تُفتح شاشته ولو بلا إنترنت، وغيره يُسأل عنه قبل أن يبدأ كشف
class ScanAnyScreen extends ConsumerStatefulWidget {
  const ScanAnyScreen({super.key});

  @override
  ConsumerState<ScanAnyScreen> createState() => _ScanAnyScreenState();
}

class _ScanAnyScreenState extends ConsumerState<ScanAnyScreen> with Submitting {
  /// ليست معه. الكشف يبدأ بجوابه، لا بالمسح
  String? _foreign;

  Future<String> _read(String written) async {
    final code = normalizeCode(written);
    final found = ref.read(workDayProvider)?.scanned(code) ?? const <WorkStop>[];
    if (found.length > 1) {
      throw ApiFailure(409, 'choose_parcel', 'هذا الرقم لأكثر من شحنة معك', const {}, [
        for (final WorkStop(:number, :stop) in found)
          ParcelChoice(
            code: number,
            number: number,
            recipientName: stop.recipientName,
            merchantName: stop.merchantName,
            branchName: null,
          ),
      ]);
    }
    if (found.isEmpty) {
      setState(() => _foreign = code);
      return 'قرأنا $code';
    }
    final WorkStop(:number, :name) = found.single;
    context.go(ref.read(currentStopProvider)?.number == number ? '/day' : '/day/$number');
    return name;
  }

  Future<void> _startCount(String code) async {
    int? id;
    await submit(() async {
      final count = await ref.read(apiProvider).post('/handovers/by-label', {'code': code});
      id = count['id'] as int;
    });
    if (!mounted) return;
    if (failure?.choices case final choices? when choices.isNotEmpty) {
      final chosen = await chooseParcel(context, choices);
      return chosen == null ? null : _startCount(chosen);
    }
    if (id == null) return;
    final sync = ref.read(daySyncProvider.notifier);
    context.go('/merchants/counts/$id');
    await sync.now();
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'امسح أي ملصق',
    isBlue: true,
    onBack: () => context.go('/day'),
    children: [
      LabelReader(
        mayWrite: true,
        hint: 'زبون في قائمتك تُفتح شاشته، وشحنة تاجر يبدأ عدّها.',
        onRead: _read,
      ),
      if (_foreign case final code?)
        AppCard(
          children: [
            const Text('تستلمها من تاجر؟', style: Texts.title),
            const Text('إذا كانت عند تاجر الآن نفتح كشفاً باسمه وتبدأ العدّ منها.'),
            ?failureNotice,
            AppButton(
              'نعم، ابدأ العدّ',
              kind: ButtonKind.gold,
              isBusy: isBusy,
              onPressed: () => _startCount(code),
            ),
            AppButton(
              'لا',
              kind: ButtonKind.quiet,
              onPressed: () => setState(() => _foreign = null),
            ),
          ],
        ),
    ],
  );
}
