import 'package:dahab_kit/dahab_kit.dart';
import 'package:file_selector/file_selector.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

const uploadsPath = '/merchant-app/shipment-uploads';

final uploadsProvider = FutureProvider.autoDispose<List<UploadSummary>>((ref) async {
  final list = await ref.read(apiProvider).getList(uploadsPath);
  return [for (final upload in list) UploadSummary.fromJson(upload)];
});

final uploadProvider = FutureProvider.autoDispose.family<Upload, int>(
  (ref, id) async => Upload.fromJson(await ref.read(apiProvider).get('$uploadsPath/$id')),
);

typedef ChosenFile = ({String name, Uint8List bytes});

/// ملف من الهاتف، أو null إذا رجع بلا اختيار. xls معها ليُشرح له كيف يحفظه من جديد
final chooseFileProvider = Provider<Future<ChosenFile?> Function()>(
  (ref) => () async {
    const sheets = XTypeGroup(
      label: 'Excel',
      extensions: ['xlsx', 'csv', 'xls'],
      uniformTypeIdentifiers: [
        'org.openxmlformats.spreadsheetml.sheet',
        'public.comma-separated-values-text',
        'com.microsoft.excel.xls',
      ],
    );
    final file = await openFile(acceptedTypeGroups: const [sheets]);
    return file == null ? null : (name: file.name, bytes: await file.readAsBytes());
  },
);

/// أين وصل الملف، بجملة
(Tone, String) stateOfUpload(UploadSummary upload) => switch (upload) {
  UploadSummary(:final ready) when ready > 0 => (
    Tone.warn,
    '${formatNumber(ready)} جاهزة ولم تُنشأ',
  ),
  UploadSummary(:final doubtful) when doubtful > 0 => (
    Tone.warn,
    '${formatNumber(doubtful)} تحتاج قرارك',
  ),
  UploadSummary(:final created, :final refused) when created > 0 => (
    Tone.good,
    [
      'أُنشئت ${formatNumber(created)}',
      if (refused > 0) 'ورُفضت ${formatNumber(refused)}',
    ].join('، '),
  ),
  UploadSummary(:final refused) when refused > 0 => (
    Tone.bad,
    'رُفضت كلها: ${formatNumber(refused)}',
  ),
  _ => (Tone.warn, 'حدد أعمدته'),
};
