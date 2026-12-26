import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

typedef Place = ({double lat, double lng});

/// أين هو الآن. null إذا لم يسمح أو لم يُعرف، ولا ينتظره شيء
final locateProvider = Provider<Locate>((ref) => _locate);
typedef Locate = Future<Place?> Function(Duration patience);

/// أغلق صاحبه الموقع، فلن يسأله الهاتف عنه مرة أخرى
final locationBlockedProvider = FutureProvider.autoDispose<bool>((ref) async {
  try {
    return !await Geolocator.isLocationServiceEnabled() ||
        await Geolocator.checkPermission() == LocationPermission.deniedForever;
  } on PlatformException {
    return false;
  }
});

Future<void> openLocationSettings() async => await Geolocator.isLocationServiceEnabled()
    ? await Geolocator.openAppSettings()
    : await Geolocator.openLocationSettings();

/// داخل بناية قد لا يصل القمر، فلا يُنتظر أكثر من [patience]
Future<Place?> _locate(Duration patience) async {
  try {
    if (!await Geolocator.isLocationServiceEnabled()) return null;
    var allowed = await Geolocator.checkPermission();
    if (allowed == LocationPermission.denied) allowed = await Geolocator.requestPermission();
    if (allowed != LocationPermission.always && allowed != LocationPermission.whileInUse) {
      return null;
    }
    final at = await Geolocator.getCurrentPosition(
      locationSettings: LocationSettings(timeLimit: patience),
    );
    // تطبيق يزوّر الموقع كأنه بلا موقع
    return at.isMocked ? null : (lat: at.latitude, lng: at.longitude);
  } on TimeoutException {
    return null;
  } on LocationServiceDisabledException {
    return null;
  } on PermissionRequestInProgressException {
    return null;
  } on PositionUpdateException {
    return null;
  } on PlatformException {
    return null;
  }
}
