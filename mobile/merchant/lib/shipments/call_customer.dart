import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart' show PlatformException;
import 'package:flutter/widgets.dart';
import 'package:url_launcher/url_launcher.dart';

Future<void> callCustomer(BuildContext context, String phone) async {
  try {
    if (await launchUrl(Uri(scheme: 'tel', path: phone))) return;
  } on PlatformException {
    // بعض الأجهزة اللوحية لا تملك تطبيق هاتف.
  }
  if (context.mounted) showToast(context, 'تعذّر فتح الاتصال. رقم الزبون ${formatPhone(phone)}');
}
