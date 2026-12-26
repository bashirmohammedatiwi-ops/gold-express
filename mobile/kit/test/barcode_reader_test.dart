// رقم النسخة لا تنشره المكتبة، وملفنا يجب أن يطابقه
// ignore: implementation_imports
import 'package:mobile_scanner/src/web/web_library_versions.dart';

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('قارئ الخطوط في نسخة المتصفح هو الذي تنتظره المكتبة', () {
    final script = File('scan/barcode_reader.js').readAsStringSync();
    expect(script, contains('// ما قبل هذا السطر zxing-wasm $zxingWasmVersion كما نُشر'));
  });
}
