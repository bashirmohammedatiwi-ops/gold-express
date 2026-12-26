import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../ui/theme.dart';

/// نسخة المتصفح بلا قارئ للخطوط في بعض الهواتف، فيُحمّل من خادمنا عندما تُفتح الكاميرا
const _webReader = 'assets/packages/dahab_kit/scan/barcode_reader.js';

/// الكاميرا الحقيقية. الاختبارات تضع مكانها زراً يقرأ رقماً
final cameraProvider = Provider<Widget Function(ValueChanged<String> onCode)>((ref) => _Camera.new);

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
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MobileScanner(
    controller: _controller,
    onDetect: (seen) {
      if (seen.barcodes.firstOrNull?.rawValue case final code?) widget.onCode(code);
    },
    errorBuilder: (context, problem) => ColoredBox(
      color: context.palette.sand,
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            problem.errorCode == MobileScannerErrorCode.permissionDenied
                ? 'اسمح للتطبيق بالكاميرا من إعدادات هاتفك، ثم افتح هذه الشاشة من جديد.'
                : 'لم تعمل الكاميرا. أغلق هذه الشاشة وافتحها. إذا تكرر ذلك فاتصل بالفرع.',
            textAlign: TextAlign.center,
          ),
        ),
      ),
    ),
  );
}
