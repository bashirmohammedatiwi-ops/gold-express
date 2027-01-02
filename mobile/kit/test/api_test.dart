import 'dart:convert';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/src/session_cookies.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  http.Response answer(Object body, int status, [Map<String, String> headers = const {}]) =>
      http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: headers);

  Api apiOf(MockClientHandler handler, {void Function()? onSignedOut}) =>
      Api(address: 'https://server.test', client: MockClient(handler), onSignedOut: onSignedOut);

  test('يقرأ عنوان السيرفر من الملف الذي أضيف عند التوقيع', () async {
    final assets = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    assets.setMockMessageHandler('flutter/assets', (message) async {
      expect(utf8.decode(message!.buffer.asUint8List()), addressFile);
      return ByteData.sublistView(utf8.encode('https://10.0.0.1:8445\n'));
    });
    addTearDown(() => assets.setMockMessageHandler('flutter/assets', null));
    final provided = ProviderContainer();
    addTearDown(provided.dispose);
    expect(await provided.read(apiProvider).address, 'https://10.0.0.1:8445');
  });

  test('ملف لم يكتمل بلا عنوان: يقول ذلك لصاحبه، ولا يقول إن الإنترنت مقطوع', () async {
    final assets = TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    // ما قُرئ في اختبار قبله يبقى في الذاكرة
    rootBundle.evict(addressFile);
    assets.setMockMessageHandler('flutter/assets', (_) async => null);
    addTearDown(() => assets.setMockMessageHandler('flutter/assets', null));
    final provided = ProviderContainer();
    addTearDown(provided.dispose);
    await expectLater(provided.read(apiProvider).get('/health'), throwsA(ApiFailure.unsigned));
  });

  test('يحفظ الجلسة ويرسلها، وتبقى بعد إغلاق التطبيق، ويمسحها الخروج', () async {
    final sent = <String?>[];
    Future<http.Response> server(http.Request request) async {
      sent.add(request.headers['cookie']);
      final cookie = switch (request.url.path) {
        '/api/login' => 'session=abc; Max-Age=600; Path=/; HttpOnly, device=d1; Path=/',
        '/api/logout' => 'session=; Max-Age=0; Path=/',
        _ => null,
      };
      return answer({}, 200, {'set-cookie': ?cookie});
    }

    await apiOf(server).post('/login');
    await apiOf(server).get('/me');
    await apiOf(server).post('/logout');
    await apiOf(server).get('/me');
    expect(sent, [null, 'session=abc; device=d1', 'session=abc; device=d1', 'device=d1']);
  });

  test('خطأ السيرفر برسالته وحقوله', () async {
    final api = apiOf(
      (_) async => answer({
        'code': 'invalid',
        'message': 'راجع الحقول',
        'fields': {'phone': 'الرقم ناقص'},
      }, 422),
    );
    await expectLater(
      api.post('/any'),
      throwsA(
        isA<ApiFailure>().having((one) => one.status, 'status', 422).having(
          (one) => one.fields,
          'fields',
          {'phone': 'الرقم ناقص'},
        ),
      ),
    );
  });

  test('انقطاع الإنترنت، وصفحة الوكيل عند توقف السيرفر، رسالة واحدة مفهومة', () async {
    final offline = apiOf((_) async => throw http.ClientException('no route'));
    final stopped = apiOf((_) async => http.Response('<html>502</html>', 502));
    for (final api in [offline, stopped]) {
      await expectLater(api.get('/any'), throwsA(ApiFailure.offline));
    }
  });

  test('انتهاء الجلسة يُعلن مرة، والسؤال عمن دخل لا يعلنه', () async {
    var ended = 0;
    final api = apiOf(
      (_) async => answer({'code': 'unauthenticated', 'message': 'انتهت الجلسة'}, 401),
      onSignedOut: () => ended++,
    );
    expect(await api.whoAmI('/me'), isNull);
    expect(ended, 0);
    await expectLater(api.get('/team'), throwsA(isA<ApiFailure>()));
    expect(ended, 1);
  });

  test('كلمة سر خاطئة ليست خروجاً', () async {
    var ended = 0;
    final api = apiOf(
      (_) async => answer({'code': 'bad_credentials', 'message': 'غير صحيحة'}, 401),
      onSignedOut: () => ended++,
    );
    await expectLater(api.post('/login'), throwsA(isA<ApiFailure>()));
    expect(ended, 0);
  });

  test('قيمة أضافها السيرفر بعد هذه النسخة لا توقف التطبيق', () {
    expect(MemberJob.of('new_job'), MemberJob.unknown);
  });

  test('SessionCookies لا ترسل شيئاً قبل أول دخول', () async {
    expect(await SessionCookies().headers(), isEmpty);
  });
}
