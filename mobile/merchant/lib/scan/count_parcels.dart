import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// يعدّ طروداً أمامه بالكاميرا: ما مسحه، وما بقي باسمه
class CountParcels extends StatefulWidget {
  const CountParcels(this.parcels, {super.key, required this.finish, this.beside});
  final List<OwnParcel> parcels;

  /// أزرار الأسفل، بحسب ما لم يُمسح بعد
  final List<Widget> Function(List<OwnParcel> left) finish;

  /// ما يُعمل بالطرد الذي مُسح الآن
  final Widget Function(OwnParcel last)? beside;

  @override
  State<CountParcels> createState() => _CountParcelsState();
}

class _CountParcelsState extends State<CountParcels> {
  /// بترتيب مسحها
  final _seen = <String>{};

  Future<String> _read(String written) async {
    final code = normalizeCode(written);
    final byNumber = widget.parcels.where((one) => one.number == code).toList();
    final all = byNumber.isNotEmpty
        ? byNumber
        : widget.parcels.where((one) => one.codes.contains(code)).toList();
    // وصل واحد لطردين: يبقى السؤال عن الذي لم يُمسح
    final fresh = all.where((one) => !_seen.contains(one.number)).toList();
    if (all.isEmpty) {
      throw const ApiFailure(404, 'unknown_code', 'ليس من الطرود التي تعدّها الآن');
    }
    if (fresh.isEmpty) throw const ApiFailure(409, 'already_scanned', 'مسحته قبل قليل');
    if (fresh.length > 1) {
      throw ApiFailure(409, 'choose_parcel', 'هذا الرقم لأكثر من طرد', const {}, [
        for (final one in fresh)
          ParcelChoice(
            code: one.number,
            number: one.number,
            recipientName: one.recipientName,
            merchantName: null,
            branchName: null,
          ),
      ]);
    }
    final parcel = fresh.single;
    setState(() => _seen.add(parcel.number));
    final name = parcel.recipientName ?? parcel.number;
    return parcel.pieces > 1 ? '$name، وقطعه ${parcel.pieces}. تأكد أنها كلها أمامك.' : name;
  }

  @override
  Widget build(BuildContext context) {
    final parcels = widget.parcels;
    final left = parcels.where((one) => !_seen.contains(one.number)).toList();
    final last = parcels.where((one) => one.number == _seen.lastOrNull).firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        CountedCard(_seen.length, 'من ${formatNumber(parcels.length)}'),
        if (left.isEmpty)
          const Notice('عددتها كلها، ولا ينقصك شيء.', tone: Tone.good)
        else
          LabelReader(
            key: const ValueKey('reader'),
            mayWrite: true,
            hint: 'امسح ملصق كل طرد، أو رقم وصله.',
            onRead: _read,
          ),
        if (last != null) ?widget.beside?.call(last),
        ...widget.finish(left),
        if (left.isNotEmpty && _seen.isNotEmpty)
          Disclosure('لم تُمسح (${left.length})', children: [_Rows(left)]),
      ],
    );
  }
}

class _Rows extends StatelessWidget {
  const _Rows(this.parcels);
  final List<OwnParcel> parcels;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final one in parcels)
      LineRow(title: one.recipientName ?? one.number, note: [?one.areaName, one.number].join('، ')),
  ]);
}
