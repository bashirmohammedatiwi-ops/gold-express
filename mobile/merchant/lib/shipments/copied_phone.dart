/// نحذف علامات اتجاه النص، ونترك الشرطة في مرجع الوصل كما هي.
String localDigits(String text) => text
    .trim()
    .replaceAll(RegExp('[\u200e\u200f\u061c]'), '')
    .replaceAllMapped(RegExp('[٠-٩۰-۹]'), (match) {
      final code = match[0]!.codeUnitAt(0);
      final zero = code >= 0x06F0 ? 0x06F0 : 0x0660;
      return (code - zero).toString();
    });

/// لا تُقتطع أول 11 خانة من مفتاح دولي أو من رسالة فيها أكثر من رقم.
String? copiedPhone(String text, {bool searching = false}) {
  final compact = localDigits(text).replaceAll(RegExp(r'[ \u00a0\u202f()-]'), '');
  final match = RegExp(r'^(?:\+964|00964)?0?(7[0-9]{9})$').firstMatch(compact);
  if (match == null) return null;
  // رقم من عشر خانات قد يكون رقم شحنة، فلا نضيف إليه صفراً عند البحث.
  if (searching && compact.startsWith('7')) return null;
  return '0${match[1]}';
}
