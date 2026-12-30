part of 'blank_labels.dart';

class _LabelBatch {
  const _LabelBatch(this.id, this.createdAt, this.count, this.remaining);
  final String id;
  final String createdAt;
  final int count;
  final int remaining;

  static final _uuid = RegExp(r'^[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}$');

  static _LabelBatch parse(Object? value) {
    if (value
        case {
          'requestId': final String id,
          'createdAt': final String at,
          'count': final int count,
          'remaining': final int remaining,
        }
        when _uuid.hasMatch(id) &&
            DateTime.tryParse(at) != null &&
            count > 0 &&
            count <= 100 &&
            remaining >= 0 &&
            remaining <= count) {
      return _LabelBatch(id, at, count, remaining);
    }
    throw const ApiFailure(0, 'invalid_batch', 'تعذّرت قراءة تفاصيل الدفعة.');
  }
}

class _LabelHistory extends ConsumerStatefulWidget {
  const _LabelHistory({
    required this.storeId,
    required this.storeName,
    required this.paper,
    required this.allowed,
    required this.check,
    required this.session,
  });
  final int? storeId;
  final String storeName;
  final LabelPaper paper;
  final bool Function(MemberNow, int?) allowed;
  final VoidCallback check;
  final Map<int?, _Request> session;

  @override
  ConsumerState<_LabelHistory> createState() => _LabelHistoryState();
}

class _LabelHistoryState extends ConsumerState<_LabelHistory> with Submitting {
  late LabelPaper _paper = widget.paper;
  late Future<List<_LabelBatch>> _history = _load();
  String? _selected;

  void _check() {
    if (!mounted) throw const ApiFailure(409, 'closed', 'أُغلق سجل الدفعات.');
    widget.check();
  }

  Future<List<_LabelBatch>> _load() async {
    _check();
    final response = await ref.read(apiProvider).get(_labelsPath, {'storeId': ?widget.storeId});
    _check();
    final batches = response['batches'];
    if (batches is! List) throw const ApiFailure(0, 'invalid_history', 'تعذّرت قراءة الدفعات.');
    return batches.take(20).map(_LabelBatch.parse).toList();
  }

  void _reload() {
    if (isBusy ||
        !widget.allowed(ref.read(nowProvider), ref.read(workplaceProvider)) ||
        !identical(widget.session, ref.read(_pending))) {
      return;
    }
    setState(() {
      _selected = null;
      failure = null;
      _history = _load();
    });
  }

  Future<void> _download(_LabelBatch batch) async {
    if (isBusy || batch.remaining == 0) return;
    _selected = batch.id;
    final ok = await submit(() => _shareLabels(ref.read(apiProvider), _check, batch.id, _paper));
    // المشاركة لا تعني استعمال الرقم. يحدد الخادم الرصيد عند عودة المستخدم.
    if (mounted && (ok || failure?.status == 409 || failure?.status == 410)) {
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.allowed(ref.watch(nowProvider), ref.watch(workplaceProvider)) ||
        !identical(widget.session, ref.watch(_pending))) {
      return const Notice('تغيّر مكان العمل أو المتجر. أعد فتح الدفعات.', tone: Tone.warn);
    }
    final p = context.palette;
    return PopScope(
      canPop: !isBusy,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          Row(
            children: [
              Expanded(child: Text('المتجر · ${widget.storeName}', style: Texts.strong)),
              IconButton(
                tooltip: 'تحديث الدفعات',
                onPressed: isBusy ? null : _reload,
                icon: Icon(LucideIcons.refreshCw, color: p.link, size: 21),
              ),
            ],
          ),
          Text(
            'آخر 20 دفعة أصدرتها لهذا المتجر. ملف الطباعة يضمّ الملصقات غير المستخدمة فقط.',
            style: Texts.small.copyWith(color: p.muted),
          ),
          FutureBuilder<List<_LabelBatch>>(
            future: _history,
            builder: (context, snapshot) {
              if (snapshot.connectionState != ConnectionState.done) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snapshot.hasError) {
                final problem = snapshot.error;
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 10,
                  children: [
                    Notice(
                      problem is ApiFailure ? problem.message : 'تعذّر تحميل الدفعات.',
                      tone: Tone.bad,
                    ),
                    AppButton('إعادة المحاولة', onPressed: _reload),
                  ],
                );
              }
              final batches = snapshot.requireData;
              if (batches.isEmpty) return const Notice('لم تصدر ملصقات فارغة لهذا المتجر بعد.');
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: 12,
                children: [
                  if (batches.any((batch) => batch.remaining > 0)) ...[
                    ChoiceChips<LabelPaper>(
                      options: const [(LabelPaper.label, '10 × 15 سم'), (LabelPaper.a4, 'A4')],
                      chosen: _paper,
                      wraps: true,
                      onChoose: (paper) {
                        if (!isBusy) setState(() => _paper = paper);
                      },
                    ),
                    if (_paper == LabelPaper.a4)
                      const Text('أربعة ملصقات في ورقة A4.', style: Texts.small),
                  ],
                  for (final batch in batches) _card(context, batch),
                ],
              );
            },
          ),
          AppButton(
            'رجوع إلى الإصدار',
            kind: ButtonKind.quiet,
            onPressed: isBusy ? null : () => Navigator.pop(context),
          ),
        ],
      ),
    );
  }

  Widget _card(BuildContext context, _LabelBatch batch) {
    final p = context.palette;
    final available = batch.remaining > 0;
    final selected = batch.id == _selected;
    return AppCard(
      key: ValueKey(batch.id),
      padding: const EdgeInsets.all(14),
      children: [
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 6,
          runSpacing: 6,
          children: [
            Text(formatMoment(batch.createdAt), style: Texts.strong),
            Pill(
              available ? 'المتبقي ${batch.remaining}' : 'استُخدمت بالكامل',
              tone: available ? PillTone.good : PillTone.plain,
            ),
          ],
        ),
        ExcludeSemantics(
          child: LinearProgressIndicator(
            value: batch.remaining / batch.count,
            minHeight: 7,
            borderRadius: Shape.pill,
            color: p.good,
            backgroundColor: p.line,
          ),
        ),
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          spacing: 10,
          runSpacing: 4,
          children: [
            Text('الإجمالي ${batch.count}', style: Texts.body),
            Text('المستعمل ${batch.count - batch.remaining}', style: Texts.body),
          ],
        ),
        if (selected && failure != null) Notice(failure!.message, tone: Tone.bad),
        if (available)
          AppButton(
            'تنزيل المتبقي · ${_paper == LabelPaper.a4 ? 'A4' : '10 × 15'}',
            icon: LucideIcons.download,
            kind: ButtonKind.plain,
            isSmall: true,
            isBusy: isBusy && selected,
            onPressed: isBusy ? null : () => _download(batch),
          ),
      ],
    );
  }
}
