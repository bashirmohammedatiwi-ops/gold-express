import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  double contrast(Color one, Color other) {
    final [light, dark] = [one.computeLuminance(), other.computeLuminance()]
      ..sort((a, b) => b.compareTo(a));
    return (light + 0.05) / (dark + 0.05);
  }

  for (final (name, palette) in [('النهار', Look.route.day), ('الليل', Look.route.night)]) {
    test('الشكل الثاني، $name: النص مقروء على ما تحته', () {
      final pairs = {
        for (final under in [palette.sand, palette.panel, palette.wash]) ...{
          (palette.ink, under),
          (palette.muted, under),
          (palette.link, under),
        },
        ...{(palette.link, palette.tint), (palette.goldText, palette.goldWash)},
        ...{(palette.good, palette.goodWash), (palette.bad, palette.badWash)},
        ...{(palette.back, palette.backWash), (Palette.onHero, palette.brand)},
        ...{(Palette.onHero, palette.hero), (Palette.onHeroMuted, palette.hero)},
        (Palette.onGold, Palette.gold),
      };
      for (final (text, under) in pairs) {
        expect(contrast(text, under), greaterThanOrEqualTo(4.5), reason: '$text على $under');
      }
      expect(contrast(palette.controlLine, palette.panel), greaterThanOrEqualTo(3));
    });
  }

  test('الدرب: شحنة لكل معيّن، وفوق العشرين بنسبتها', () {
    expect(Trail.marksOf(6, 14), (14, 6));
    expect(Trail.marksOf(30, 60), (20, 10));
    expect(Trail.marksOf(59, 60), (20, 19));
    expect(Trail.marksOf(60, 60), (20, 20));
  });

  test('عدد الشحنات بالكلام', () {
    expect([1, 2, 5, 11, 104, 112].map(countParcels), [
      ...['شحنة واحدة', 'شحنتان', '5 شحنات', '11 شحنة', '104 شحنات', '112 شحنة'],
    ]);
  });
}
