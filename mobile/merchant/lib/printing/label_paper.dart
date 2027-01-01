import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:material_ui/material_ui.dart';

const _storage = FlutterSecureStorage();
const _key = 'label_paper_v1';

/// مقاس ورق طابعته. يُختار مرة ويبقى في هذا الهاتف، فالطابعة لا تتبدل كل يوم
class LabelPaperChoice extends AsyncNotifier<LabelPaper> {
  @override
  Future<LabelPaper> build() async {
    final saved = LabelPaper.of(await _storage.read(key: _key) ?? '');
    return saved == LabelPaper.unknown ? LabelPaper.label : saved;
  }

  Future<void> choose(LabelPaper paper) async {
    state = AsyncData(paper);
    try {
      await _storage.write(key: _key, value: paper.code);
    } on Exception {
      // هاتف لا يحفظ: يبقى الاختيار ما دام التطبيق مفتوحاً
    }
  }
}

final labelPaperProvider = AsyncNotifierProvider<LabelPaperChoice, LabelPaper>(
  LabelPaperChoice.new,
);

extension PaperText on LabelPaper {
  String get label => switch (this) {
    LabelPaper.square => 'ملصق 10×10',
    LabelPaper.a4 => 'ورق عادي A4',
    _ => 'ملصق 10×15',
  };
  String get note => switch (this) {
    LabelPaper.a4 => 'أربعة ملصقات في الورقة، تقصّها وتلصقها',
    _ => 'لطابعة الملصقات الصغيرة',
  };
}

class PaperChoice extends ConsumerWidget {
  const PaperChoice({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final paper = ref.watch(labelPaperProvider).value ?? LabelPaper.label;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 8,
      children: [
        const Text('نوع الورق', style: Texts.strong),
        ChoiceChips<LabelPaper>(
          wraps: true,
          options: [
            for (final one in LabelPaper.values)
              if (one != LabelPaper.unknown) (one, one.label),
          ],
          chosen: paper,
          onChoose: ref.read(labelPaperProvider.notifier).choose,
        ),
        Text(paper.note, style: Texts.small.copyWith(color: context.palette.muted)),
      ],
    );
  }
}
