import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../ui/button.dart';
import '../ui/theme.dart';

/// نسخة المتصفح بلا قارئ للخطوط في بعض الهواتف، فيُحمّل من خادمنا عندما تُفتح الكاميرا
const _webReader = 'assets/packages/dahab_kit/scan/barcode_reader.js';

/// الكاميرا الحقيقية. الاختبارات تضع مكانها زراً يقرأ رقماً
final cameraProvider = Provider<Widget Function(ValueChanged<String> onCode)>((ref) => _Camera.new);

/// توقفت الكاميرا أو عادت، فيعرف من حولها هل يقول «وجّهها إلى الملصق»
class CameraStopped extends Notification {
  const CameraStopped({required this.isStopped});
  final bool isStopped;
}

class _Camera extends StatefulWidget {
  const _Camera(this.onCode);
  final ValueChanged<String> onCode;

  @override
  State<_Camera> createState() => _CameraState();
}

class _CameraState extends State<_Camera> {
  /// الخطوط وحدها: المربع على ملصقنا رابط يفتحه الزبون
  final _controller = MobileScannerController(
    formats: const [
      BarcodeFormat.code128,
      BarcodeFormat.code39,
      BarcodeFormat.ean13,
      BarcodeFormat.itf14,
    ],
  );

  @override
  void initState() {
    super.initState();
    if (kIsWeb) MobileScannerPlatform.instance.setBarcodeLibraryScriptUrl(_webReader);
    _controller.addListener(_tellStopped);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _tellStopped() {
    if (mounted) CameraStopped(isStopped: _controller.value.error != null).dispatch(context);
  }

  @override
  Widget build(BuildContext context) => MobileScanner(
    controller: _controller,
    onDetect: (seen) {
      if (seen.barcodes.firstOrNull?.rawValue case final code?) widget.onCode(code);
    },
    placeholderBuilder: (_) => const _Frame(),
    errorBuilder: (context, problem) {
      final isDenied = problem.errorCode == MobileScannerErrorCode.permissionDenied;
      return _Frame(
        text: isDenied
            ? 'الكاميرا ممنوعة على هذا التطبيق. إذا لم يسألك هاتفك فاسمح بها من إعداداته.'
            : 'لم تعمل الكاميرا.',
        action: isDenied ? 'اسمح بالكاميرا' : 'حاول من جديد',
        onAction: _controller.start,
      );
    },
  );
}

/// مكان الكاميرا قبل أن تعمل، أو حين لا تعمل: داكن كصورتها، فلا يبدو جزءاً فارغاً من الصفحة
class _Frame extends StatelessWidget {
  const _Frame({this.text, this.action = '', this.onAction});
  final String? text;
  final String action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: Palette.onGold,
    child: Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          spacing: 16,
          children: [
            const Icon(LucideIcons.camera, size: 36, color: Palette.onHeroMuted),
            if (text case final text?) ...[
              Text(
                text,
                textAlign: TextAlign.center,
                style: Texts.body.copyWith(color: Palette.onHero),
              ),
              AppButton(action, kind: ButtonKind.plain, onPressed: onAction),
            ],
          ],
        ),
      ),
    ),
  );
}
