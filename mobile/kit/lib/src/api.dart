import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;

import 'contracts.g.dart';
import 'session_cookies.dart';

/// خطأ يفهمه المستخدم: رسالة السيرفر نفسها، أو أن الاتصال انقطع
class ApiFailure implements Exception {
  const ApiFailure(
    this.status,
    this.code,
    this.message, [
    this.fields = const {},
    this.choices = const [],
  ]);

  static const offline = ApiFailure(0, 'offline', 'تعذر الاتصال. تأكد من الإنترنت وحاول مرة ثانية');

  /// ملف بُني ولم يمر على sign.sh، فلا عنوان سيرفر فيه
  static const unsigned = ApiFailure(
    0,
    'unsigned',
    'هذا الملف غير مكتمل ولا يعرف عنوان السيرفر. اطلب ملف التنصيب من فرعك',
  );

  final int status;
  final String code;
  final String message;

  /// خطأ كل حقل باسمه، ويظهر تحته
  final Map<String, String> fields;

  /// ما مُسح يطابق أكثر من شحنة، ويُعاد برمز المختارة
  final List<ParcelChoice> choices;

  @override
  String toString() => message;
}

typedef Json = Map<String, dynamic>;

class DownloadedFile {
  const DownloadedFile(this.name, this.mimeType, this.bytes);
  final String name;
  final String mimeType;
  final Uint8List bytes;
}

class Api {
  Api({
    required this.address,
    http.Client? client,
    SessionCookies? cookies,
    this.onSignedOut,
    this.onTooOld,
    this.say = _asIs,
  }) : _client = client ?? http.Client(),
       _cookies = cookies ?? SessionCookies();

  static String _asIs(String text) => text;

  static const _sessionEnded = 'unauthenticated';
  static const _tooOld = 'app_too_old';
  static const _timeout = Duration(seconds: 25);

  /// فارغ في المتصفح: السيرفر على العنوان نفسه
  final FutureOr<String> address;

  /// السيرفر أنهى الجلسة: أُوقف الموظف، أو خرج من جهاز آخر
  final void Function()? onSignedOut;

  /// السيرفر لم يعد يقبل هذه النسخة
  final void Function()? onTooOld;

  /// رسائل السيرفر بكلمات هذا التطبيق: التاجر يقرأ «طلب» حيث يقرأ موظفنا «شحنة»
  final String Function(String text) say;
  final http.Client _client;
  final SessionCookies _cookies;

  Future<Json> get(String path, [Map<String, Object?> query = const {}]) async =>
      _object(await _send('GET', path, query: query));

  /// null لما لم يُكتب بعد
  Future<Json?> getIfAny(String path) async =>
      jsonDecode(utf8.decode((await _send('GET', path)).bodyBytes)) as Json?;

  Future<List<Json>> getList(String path, [Map<String, Object?> query = const {}]) async =>
      _list(await _send('GET', path, query: query));

  /// من دخل الآن؟ null لمن لم يدخل، ولا يُعد ذلك خروجاً
  Future<Json?> whoAmI(String path) async {
    try {
      return _object(await _send('GET', path, asksWho: true));
    } on ApiFailure catch (failure) {
      if (failure.code == _sessionEnded) return null;
      rethrow;
    }
  }

  Future<Json> post(String path, [Object body = const <String, Object?>{}]) async =>
      _object(await _send('POST', path, body: body));

  Future<List<Json>> postList(String path, Object body) async =>
      _list(await _send('POST', path, body: body));

  /// الصورة وحدها في الطلب. ومدتها أطول، فالإنترنت قد يكون ضعيفاً.
  /// PUT لصورة اختار الهاتف رقمها، فإعادتها لا تكررها
  Future<Json> upload(
    String path,
    Uint8List bytes, {
    required String mimeType,
    String method = 'POST',
    Map<String, Object?> query = const {},
  }) async => _object(
    await _send(
      method,
      path,
      query: query,
      bytes: bytes,
      mimeType: mimeType,
      timeout: const Duration(minutes: 2),
    ),
  );

  Future<Json> put(String path, Object body) async => _object(await _send('PUT', path, body: body));

  Future<List<Json>> putList(String path, Object body) async =>
      _list(await _send('PUT', path, body: body));

  Future<Json> delete(String path) async => _object(await _send('DELETE', path));

  Future<DownloadedFile> download(String path, Map<String, Object?> query) async {
    final response = await _send('GET', path, query: query);
    return DownloadedFile(
      _fileName(response.headers['content-disposition'] ?? ''),
      response.headers['content-type'] ?? 'application/octet-stream',
      response.bodyBytes,
    );
  }

  Future<http.Response> _send(
    String method,
    String path, {
    Map<String, Object?> query = const {},
    Object? body,
    Uint8List? bytes,
    String mimeType = 'application/json',
    Duration timeout = _timeout,
    bool asksWho = false,
  }) async {
    final filters = {
      for (final MapEntry(:key, :value) in query.entries)
        if (value != null) key: '$value',
    };
    final url = Uri.parse('${await address}/api$path');
    final request = http.Request(
      method,
      filters.isEmpty ? url : url.replace(queryParameters: filters),
    );
    request.headers.addAll(await _cookies.headers());
    // ليعرف المدير أي هاتف دخل. المتصفح يقول اسمه بنفسه
    if (!kIsWeb) {
      request.headers['user-agent'] = 'DahabExpress/$appBuild (${defaultTargetPlatform.name})';
    }
    request.headers['x-app-build'] = '$appBuild';
    final content = bytes ?? (body == null ? null : utf8.encode(jsonEncode(body)));
    if (content != null) {
      request.headers['content-type'] = mimeType;
      request.bodyBytes = content;
    }
    final http.Response response;
    try {
      response = await _client.send(request).then(http.Response.fromStream).timeout(timeout);
    } on Exception {
      throw ApiFailure.offline;
    }
    await _cookies.keep(response.headersSplitValues['set-cookie'] ?? const []);
    if (response.statusCode < 300) return response;
    final failure = _failure(response);
    if (failure.code == _sessionEnded && !asksWho) onSignedOut?.call();
    if (failure.code == _tooOld) onTooOld?.call();
    throw failure;
  }

  static Json _object(http.Response response) =>
      jsonDecode(utf8.decode(response.bodyBytes)) as Json;

  static List<Json> _list(http.Response response) =>
      (jsonDecode(utf8.decode(response.bodyBytes)) as List).cast<Json>();

  /// الوكيل أمام السيرفر قد يرد بصفحة ليست JSON عندما يتوقف السيرفر
  ApiFailure _failure(http.Response response) {
    try {
      final body = ErrorBody.fromJson(_object(response));
      return ApiFailure(response.statusCode, body.code, say(body.message), {
        for (final MapEntry(:key, :value) in (body.fields ?? const {}).entries) key: say(value),
      }, body.choices ?? const []);
    } on Object {
      return ApiFailure.offline;
    }
  }

  static String _fileName(String disposition) {
    final encoded = RegExp(r"filename\*=UTF-8''([^;]+)").firstMatch(disposition)?.group(1);
    return encoded == null ? 'file' : Uri.decodeComponent(encoded);
  }
}

/// يزيد مع كل نسخة تُنشر، ويُكتب عند البناء مع رقم المتجر نفسه: --dart-define=BUILD=2
const appBuild = int.fromEnvironment('BUILD', defaultValue: 1);

/// عنوان السيرفر يُحدد عند البناء: --dart-define=API=https://...
const _address = String.fromEnvironment('API');

/// أو يُضاف إلى ملف التنصيب عند توقيعه (mobile/release/sign.sh)، فيُبنى مرة لأكثر من خادم
@visibleForTesting
const addressFile = 'server-address.txt';

FutureOr<String> _readAddress() => kIsWeb || _address.isNotEmpty
    ? _address
    : rootBundle
          .loadString(addressFile)
          .then((address) => address.trim(), onError: (_) => throw ApiFailure.unsigned);

/// يزيد كلما قال السيرفر إن الجلسة انتهت، فيسأل التطبيق من جديد من الداخل
class SignedOut extends Notifier<int> {
  @override
  int build() => 0;
  void again() => state++;
}

final signedOutProvider = NotifierProvider<SignedOut, int>(SignedOut.new);

/// قال السيرفر إن هذه النسخة لم تعد مقبولة، ولو كان التطبيق مفتوحاً منذ أيام
class TooOld extends Notifier<bool> {
  @override
  bool build() => false;
  void now() => state = true;
}

final tooOldProvider = NotifierProvider<TooOld, bool>(TooOld.new);

/// يضعها تطبيق التاجر وحده
final sayProvider = Provider<String Function(String text)>((_) => Api._asIs);

final apiProvider = Provider<Api>(
  (ref) => Api(
    address: _readAddress(),
    say: ref.read(sayProvider),
    onSignedOut: ref.read(signedOutProvider.notifier).again,
    onTooOld: ref.read(tooOldProvider.notifier).now,
  ),
);
