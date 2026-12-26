import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

const keysPath = '/merchant-app/keys';
String keyPath(int id, String rest) => '$keysPath/$id/$rest';

final keysProvider = FutureProvider.autoDispose<KeyList>((ref) async {
  ref.refreshWhileShown();
  return KeyList.fromJson(await ref.read(apiProvider).get(keysPath));
});

/// أين يستقبل نظامه إشعاراتنا. null إذا لم يكتب عنواناً
final webhookProvider = FutureProvider.autoDispose.family<Webhook?, int>((ref, id) async {
  ref.refreshWhileShown(every: const Duration(seconds: 15));
  final webhook = await ref.read(apiProvider).getIfAny(keyPath(id, 'webhook'));
  return webhook == null ? null : Webhook.fromJson(webhook);
});

/// رابط يستقبل طلبات نظام لا يعرف واجهتنا. null إذا لم يُنشأ
final intakeProvider = FutureProvider.autoDispose.family<Intake?, int>((ref, id) async {
  // وضع الرابط في نظامه وينتظر أول طلب
  ref.refreshWhileShown(every: const Duration(seconds: 5));
  final intake = await ref.read(apiProvider).getIfAny(keyPath(id, 'intake'));
  return intake == null ? null : Intake.fromJson(intake);
});

final keyLogProvider = FutureProvider.autoDispose.family<KeyLog, int>((ref, id) async {
  // من يجرّب ينتظر أمامه أن يصل
  ref.refreshWhileShown(every: const Duration(seconds: 4));
  return KeyLog.fromJson(await ref.read(apiProvider).get(keyPath(id, 'log')));
});

/// لا يعود وحده، فيُقال في الرئيسية. توقف التجريبي ينتظر حتى يفتح صاحبه الربط
bool isStoppedLink(MerchantKey key) =>
    key.mode == KeyMode.live && (key.pausedAt != null || key.webhook == WebhookState.paused);

/// حال المفتاح بجملة، ولونها
(Tone, String) stateOfKey(MerchantKey key) => switch (key) {
  MerchantKey(pausedAt: _?) => (Tone.bad, 'أوقفناه مؤقتاً لاستعمال غير معتاد'),
  MerchantKey(isPartner: true, :final createdAt) => (Tone.good, 'منذ ${formatMoment(createdAt)}'),
  MerchantKey(webhook: WebhookState.paused) => (Tone.bad, 'توقفت إشعاراته: سيرفرك لا يستقبل'),
  MerchantKey(webhook: WebhookState.down) => (Tone.warn, 'سيرفرك لا يستقبل الإشعارات الآن'),
  MerchantKey(:final lastUsedAt?) => (Tone.good, 'آخر استعمال: ${formatMoment(lastUsedAt)}'),
  _ => (Tone.neutral, 'لم يُستعمل بعد'),
};
