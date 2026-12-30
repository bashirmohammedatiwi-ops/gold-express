import 'package:dahab_kit/dahab_kit.dart';

const maxPapers = 50;
const _maxCode = 120;

enum PaperStatus { matched, unknown, many, duplicate }

class PaperRow {
  const PaperRow(this.code, this.line, this.status, {this.number, this.first});

  final String code;
  final int line;
  final PaperStatus status;
  final String? number;

  /// رقم السطر الأصلي، مع احتساب الأسطر الفارغة.
  final int? first;
}

typedef _Input = ({String code, int line, int? first});

List<_Input> _read(String input) {
  final first = <String, int>{};
  final rows = <_Input>[];
  for (final (index, value) in input.split(RegExp(r'\r\n?|\n')).indexed) {
    final code = value.trim();
    if (code.isEmpty) continue;
    final line = index + 1;
    if (rows.length == maxPapers) {
      throw const ApiFailure(
        400,
        'paper_input',
        'الحد $maxPapers وصلاً في المرة الواحدة. قسّم القائمة ثم أعد المطابقة.',
      );
    }
    if (code.length > _maxCode) {
      throw ApiFailure(
        400,
        'paper_input',
        'السطر $line أطول من $_maxCode حرفاً. تأكد من رقم الوصل.',
      );
    }
    // نساوي بين الأرقام العربية واللاتينية فقط. وقد يختلف وصلا متجر بحالة حرف.
    final normalized = normalizeCode(code);
    final key = RegExp(r'^\d+$').hasMatch(normalized) ? normalized : code;
    rows.add((code: code, line: line, first: first[key]));
    first[key] ??= line;
  }
  if (rows.isEmpty) {
    throw const ApiFailure(400, 'paper_input', 'اكتب رقم وصل واحداً على الأقل.');
  }
  return rows;
}

const _badResult = ApiFailure(502, 'paper_result', 'تعذّرت مطابقة القائمة كاملة. أعد المحاولة.');

Future<List<PaperRow>> checkPapers(Api api, String input, {int? storeId}) async {
  final rows = _read(input);
  final codes = [
    for (final row in rows)
      if (row.first == null) row.code,
  ];
  try {
    final matches = await api.postList('/merchant-app/paper-check', {
      'storeId': storeId,
      'codes': codes,
    });
    if (matches.length != codes.length) throw _badResult;
    return _combine(rows, matches);
  } on FormatException {
    throw _badResult;
  } on TypeError {
    throw _badResult;
  }
}

List<PaperRow> _combine(List<_Input> rows, List<Json> matches) {
  final seen = <String, int>{};
  var index = 0;
  return rows.map((row) {
    final (:code, :line, :first) = row;
    if (first != null) return PaperRow(code, line, PaperStatus.duplicate, first: first);
    switch (matches[index++]) {
      case {'status': 'matched', 'number': final String number} when number.isNotEmpty:
        // قد يعود وصل المتجر وملصق النقل برقم طلب واحد.
        final previous = seen.putIfAbsent(number, () => line);
        return previous == line
            ? PaperRow(code, line, PaperStatus.matched, number: number)
            : PaperRow(code, line, PaperStatus.duplicate, first: previous);
      case {'status': 'many'}:
        return PaperRow(code, line, PaperStatus.many);
      case {'status': 'unknown'}:
        return PaperRow(code, line, PaperStatus.unknown);
      default:
        throw _badResult;
    }
  }).toList();
}
