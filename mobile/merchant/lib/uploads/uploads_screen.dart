import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/from_store.dart';
import 'upload_data.dart';

/// شحنات كثيرة بملف واحد: يرفعه كما هو، أو يبدأ من نموذجنا
class UploadsScreen extends ConsumerStatefulWidget {
  const UploadsScreen({super.key});

  @override
  ConsumerState<UploadsScreen> createState() => _UploadsScreenState();
}

class _UploadsScreenState extends ConsumerState<UploadsScreen> with Submitting {
  int? _storeId;

  Future<void> _choose() async {
    final file = await ref.read(chooseFileProvider)();
    if (file == null || !mounted) return;
    late Upload upload;
    final isRead = await submit(() async {
      final sent = await ref
          .read(apiProvider)
          .upload(
            uploadsPath,
            file.bytes,
            mimeType: 'application/octet-stream',
            query: {'name': file.name, 'store': _storeId},
          );
      upload = Upload.fromJson(sent);
    });
    if (!isRead || !mounted) return;
    ref.invalidate(uploadsProvider);
    context.go('/uploads/${upload.id}');
  }

  Future<void> _takeTemplate() =>
      submit(() => takeFile(ref.read(apiProvider), '$uploadsPath/template', const {}));

  @override
  Widget build(BuildContext context) {
    final stores = ref.watch(nowProvider).stores;
    final asksStore = stores.length > 1;
    return AppScreen(
      title: 'شحنات من Excel',
      subtitle: 'ارفع ملفك كما هو',
      onBack: () => context.canPop() ? context.pop() : context.go('/new'),
      onRefresh: () => ref.refresh(uploadsProvider.future),
      footer: [
        if (asksStore && _storeId == null) const Missing('اختر المتجر'),
        AppButton(
          'اختر الملف',
          icon: LucideIcons.fileUp,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: asksStore && _storeId == null ? null : _choose,
        ),
      ],
      children: [
        AppCard(
          children: [
            const Text('كيف تبدأ؟', style: Texts.title),
            const Text('1. ارفع ملف طلباتك كما هو، ونحن نعرف أعمدته.'),
            const Text('2. ترى ما نقص في كل سطر قبل أن تُنشأ شحنة.'),
            const Text('3. الصحيح يُنشأ بضغطة، والناقص تصححه وترفعه.'),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: AppButton(
                'ليس عندي ملف، أعطني نموذجاً',
                icon: LucideIcons.fileSpreadsheet,
                kind: ButtonKind.quiet,
                isSmall: true,
                onPressed: isBusy ? null : _takeTemplate,
              ),
            ),
          ],
        ),
        if (errorOf('file') ?? errorOf('store') case final problem?)
          Notice(problem, tone: Tone.bad),
        ?failureNotice,
        if (asksStore)
          FromStore(stores, chosen: _storeId, onChoose: (id) => setState(() => _storeId = id)),
        Loaded(
          ref.watch(uploadsProvider),
          onRetry: () => ref.invalidate(uploadsProvider),
          builder: (uploads) => uploads.isEmpty ? const SizedBox.shrink() : _Before(uploads),
        ),
      ],
    );
  }
}

class _Before extends StatelessWidget {
  const _Before(this.uploads);
  final List<UploadSummary> uploads;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      const SectionTitle('ملفاتك في آخر $uploadDays أيام'),
      AppCard.rows([for (final upload in uploads) _UploadRow(upload)]),
    ],
  );
}

class _UploadRow extends StatelessWidget {
  const _UploadRow(this.upload);
  final UploadSummary upload;

  @override
  Widget build(BuildContext context) {
    final (tone, state) = stateOfUpload(upload);
    return LineRow(
      title: upload.name,
      detail: state,
      note: [formatMoment(upload.createdAt), ?upload.storeName, upload.byName].join('، '),
      mark: Dot(tone),
      onTap: () => context.go('/uploads/${upload.id}'),
    );
  }
}
