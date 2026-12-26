import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';

typedef Place = ({double lat, double lng});

/// أين هو الآن. null إذا لم يسمح أو لم يُعرف، ولا ينتظره شيء
final locateProvider = Provider<Future<Place?> Function()>((ref) => _locate);

/// داخل بناية قد لا يصل القمر، فلا ينتظره أكثر
const _patience = Duration(seconds: 15);

Future<Place?> _locate() async {
  try {
    if (!await Geolocator.isLocationServiceEnabled()) return null;
    var allowed = await Geolocator.checkPermission();
    if (allowed == LocationPermission.denied) allowed = await Geolocator.requestPermission();
    if (allowed != LocationPermission.always && allowed != LocationPermission.whileInUse) {
      return null;
    }
    final at = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(timeLimit: _patience),
    );
    return (lat: at.latitude, lng: at.longitude);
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
