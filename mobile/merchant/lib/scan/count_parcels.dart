import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/batch_screen.dart';

/// يعدّ طروداً أمامه بالكاميرا: ما مسحه، وما بقي باسمه
class CountScreen extends StatefulWidget {
  const CountScreen(
    this.parcels, {
    super.key,
    required this.title,
    required this.onRetry,
    required this.finish,
    this.beside,
    this.hidden = 0,
  });
  final AsyncValue<List<OwnParcel>> parcels;
  final String title;
  final VoidCallback onRetry;

  /// زر الأسفل، بحسب ما لم يُمسح بعد
  final Widget? Function(List<OwnParcel> left) finish;

  /// ما يُعمل بالطرد الذي مُسح الآن
  final Widget Function(OwnParcel last)? beside;

  /// عنده أكثر مما يُعدّ في مرة واحدة
  final int hidden;

  @override
  State<CountScreen> createState() => _CountScreenState();
}

class _CountScreenState extends State<CountScreen> {
  /// بترتيب مسحها
  final _seen = <String>{};

  List<OwnParcel> get _parcels => widget.parcels.value ?? const [];
  List<OwnParcel> get _left => _parcels.where((one) => !_seen.contains(one.number)).toList();

  Future<String> _read(String written) async {
    final code = normalizeCode(written);
    final byNumber = _parcels.where((one) => one.number == code).toList();
    final all = byNumber.isNotEmpty
        ? byNumber
        : _parcels.where((one) => one.codes.contains(code)).toList();
    // وصل واحد لطردين: يبقى السؤال عن الذي لم يُمسح
    final fresh = all.where((one) => !_seen.contains(one.number)).toList();
    if (all.isEmpty) {
      throw const ApiFailure(404, 'unknown_code', 'ليس من الطرود التي تعدّها الآن');
    }
    if (fresh.isEmpty) {
      final name = all.first.recipientName ?? all.first.number;
      throw ApiFailure(409, 'already_scanned', 'مسحته من قبل: $name');
    }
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
    final OwnParcel(:number, :recipientName, :pieces) = fresh.single;
    setState(() => _seen.add(number));
    final said = 'مُسح: ${recipientName ?? number}';
    return pieces > 1 ? '$said. قطعه $pieces، تأكد أنها كلها أمامك.' : said;
  }

  @override
  Widget build(BuildContext context) {
    final left = _left;
    return AppScreen(
      title: widget.title,
      isBlue: true,
      onBack: () => backFromHandovers(context),
      footer: [if (_parcels.isNotEmpty) ?widget.finish(left)],
      children: [
        Loaded(
          widget.parcels,
          onRetry: widget.onRetry,
          builder: (parcels) => parcels.isEmpty
              ? const Milestone('لا شحنات هنا الآن', stamp: Stamp())
              : _counting(parcels, left),
        ),
      ],
    );
  }

  Widget _counting(List<OwnParcel> parcels, List<OwnParcel> left) {
    final last = parcels.where((one) => one.number == _seen.lastOrNull).firstOrNull;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        BigCount(_seen.length, 'من ${formatNumber(parcels.length)}'),
        if (widget.hidden > 0)
          Notice(
            'عندك أكثر مما يُعدّ مرة واحدة. بقيت ${formatNumber(widget.hidden)} لا تظهر هنا.',
            tone: Tone.warn,
          ),
        if (left.isEmpty && widget.hidden == 0)
          const Milestone('عددتها كلها', stamp: Stamp(), text: 'ولا ينقصك شيء.')
        else if (left.isNotEmpty)
          LabelReader(
            key: const ValueKey('reader'),
            mayWrite: true,
            hint: 'امسح ملصق كل طرد، أو رقم وصله.',
            onRead: _read,
          ),
        if (last != null) ?widget.beside?.call(last),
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
