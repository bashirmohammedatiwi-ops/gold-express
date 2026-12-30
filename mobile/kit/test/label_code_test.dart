import 'package:dahab_kit/src/scan/label_code.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

Barcode qr(String value) => Barcode(format: BarcodeFormat.qrCode, rawValue: value);

void main() {
  const label = '1000000018';
  const second = '1000000972';
  const tracking = 'https://example.test/track/$label';
  test('مربع الملصق الفارغ يقرأ رقماً كاملاً وتكراره في الصورة قراءة واحدة', () {
    expect(labelFormats, contains(BarcodeFormat.qrCode));
    expect(labelCode([qr(label), qr(label)]), label);
    expect(labelCode([qr('1000000000000015')]), '1000000000000015');
    expect(labelCode([qr(label), qr(second)]), isNull);
  });
  test('لا يُقرأ رابط التتبع ولا الأرقام العارضة أو الهاتف حتى لو صحت خانة التحقق', () {
    for (final text in [
      tracking,
      '',
      ' $label',
      '$label-R1',
      '1000000019',
      '10000000000000012',
      '7701230004',
      '07701230004',
      '9647701230009',
      '123456',
      '١٠٠٠٠٠٠٠١٨',
    ]) {
      expect(labelCode([qr(text)]), isNull, reason: text);
    }
  });
  test('الخطوط تسبق المربع ولو جاء رمز آخر قبلها ولا تضيع اللواحق والأكياس', () {
    const printed = Barcode(format: BarcodeFormat.code128, rawValue: '$label-R1');
    const bag = Barcode(format: BarcodeFormat.code39, rawValue: 'K1234567');
    expect(labelCode([qr(tracking), printed]), '$label-R1');
    expect(labelCode([qr(second), bag, printed]), '$label-R1');
    expect(labelCode([printed, qr(second)]), '$label-R1');
    expect(labelCode([qr(second), bag]), 'K1234567');
    expect(labelCode([const Barcode(), qr(tracking), qr(label)]), label);
    expect(labelCode([const Barcode(rawValue: label)]), isNull);
  });
}
