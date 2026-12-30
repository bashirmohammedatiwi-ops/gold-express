import 'package:mobile_scanner/mobile_scanner.dart';

const labelFormats = [
  BarcodeFormat.code128,
  BarcodeFormat.code39,
  BarcodeFormat.ean13,
  BarcodeFormat.itf14,
  BarcodeFormat.qrCode,
];

/// قد يظهر رمز التتبع قبل الخطوط في الإطار نفسه. الأولوية لرقم Code128
/// ثم للخطوط القديمة، ومنها أرقام الطرود المرتجعة وأكواد الأكياس.
String? labelCode(Iterable<Barcode> seen) {
  String? linear;
  String? qr;
  var ambiguous = false;
  for (final barcode in seen) {
    final value = barcode.rawValue;
    if (value == null || value.trim().isEmpty) continue;
    if (barcode.format == BarcodeFormat.code128) return value;
    if (barcode.format == BarcodeFormat.qrCode) {
      if (!_labelNumber(value)) continue;
      if (qr != null && qr != value) ambiguous = true;
      qr = value;
    } else if (labelFormats.contains(barcode.format)) {
      linear ??= value;
    }
  }
  return linear ?? (ambiguous ? null : qr);
}

// مطابق لرقم الملصق الفارغ في blank-labels.routes.ts وshipment-number.ts.
// لا نستخرج رقماً من رابط أو نص. يبقى التحقق من الإصدار والملكية للخادم.
final _number = RegExp(r'^[0-9]{10,16}$');
final _phone = RegExp(r'^(?:(?:00)?964)?0?7[0-9]{9}$');
const _damm = [
  '0317598642',
  '7092154863',
  '4206871359',
  '1750983426',
  '6123045978',
  '3674209581',
  '5869720134',
  '8945362017',
  '9438617205',
  '2581436790',
];

bool _labelNumber(String value) {
  if (!_number.hasMatch(value) || _phone.hasMatch(value)) return false;
  var state = 0;
  for (final digit in value.codeUnits) {
    state = _damm[state].codeUnitAt(digit - 48) - 48;
  }
  return state == 0;
}
