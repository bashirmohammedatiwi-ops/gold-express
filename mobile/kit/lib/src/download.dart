import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import 'api.dart';
import 'submit.dart';
import 'ui/button.dart';
import 'ui/screen_parts.dart';
import 'ui/sheet.dart';

/// يقرأ ملفاً من السيرفر ويعطيه للهاتف: للحفظ أو الإرسال أو الطباعة
Future<void> takeFile(Api api, String path, Map<String, Object?> query) async =>
    _share(await api.download(path, query));

Future<void> _share(DownloadedFile file) async {
  final shared = XFile.fromData(file.bytes, mimeType: file.mimeType, name: file.name);
  await SharePlus.instance.share(ShareParams(files: [shared], fileNameOverrides: [file.name]));
}

const _printer = MethodChannel('dahab/print');

/// يفتح نافذة الطباعة في الهاتف نفسه على الملف. وحيث لا نعرفها (آيفون والمتصفح) يعطيه
/// للهاتف كما في [takeFile]، وفي قائمته «اطبع»
Future<void> printFile(Api api, String path, Map<String, Object?> query) async {
  final file = await api.download(path, query);
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
    try {
      await _printer.invokeMethod<void>('pdf', {'name': file.name, 'bytes': file.bytes});
      return;
    } on PlatformException {
      // هاتف بلا خدمة طباعة
    } on MissingPluginException {
      // تطبيق لم يضف القناة
    }
  }
  await _share(file);
}

/// زر التنزيل الواحد، في رأس كل شاشة فيها بيانات
class DownloadAction extends StatelessWidget {
  const DownloadAction(this.file, {super.key, this.filters = const {}});

  /// اسم الملف في السيرفر، بعد /exports/
  final String file;

  /// ما تعرضه الشاشة الآن، فيخرج في الملف نفسه
  final Map<String, Object?> filters;

  @override
  Widget build(BuildContext context) =>
      HeaderAction(LucideIcons.download, 'تنزيل', () => chooseFormat(context, file, filters));
}

/// ملف سطر واحد من القائمة، حيث لا رأس له
Future<void> chooseFormat(BuildContext context, String file, Map<String, Object?> filters) =>
    showSheet<void>(
      context,
      title: 'تنزيل',
      child: _Formats(file: file, filters: filters),
    );

class _Formats extends ConsumerStatefulWidget {
  const _Formats({required this.file, required this.filters});
  final String file;
  final Map<String, Object?> filters;

  @override
  ConsumerState<_Formats> createState() => _FormatsState();
}

class _FormatsState extends ConsumerState<_Formats> with Submitting {
  Future<void> _take(String format) async {
    final isDone = await submit(
      () => takeFile(ref.read(apiProvider), '/exports/${widget.file}', {
        ...widget.filters,
        'format': format,
      }),
    );
    if (isDone && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Column(
    spacing: 10,
    children: [
      ?failureNotice,
      AppButton(
        'Excel، للحساب والفرز',
        icon: LucideIcons.fileSpreadsheet,
        kind: ButtonKind.plain,
        isBusy: isBusy,
        onPressed: () => _take('xlsx'),
      ),
      AppButton(
        'PDF، للطباعة والإرسال',
        icon: LucideIcons.fileText,
        kind: ButtonKind.plain,
        isBusy: isBusy,
        onPressed: () => _take('pdf'),
      ),
    ],
  );
}
