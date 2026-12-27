import 'package:flutter/widgets.dart';

/// مربعات في صفين متساويين تملأ الشاشة
List<Widget> choiceTiles(List<Widget> tiles) => [
  for (var at = 0; at < tiles.length; at += 2)
    Expanded(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [for (final tile in tiles.skip(at).take(2)) Expanded(child: tile)],
      ),
    ),
];
