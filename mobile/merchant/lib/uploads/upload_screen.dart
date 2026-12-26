import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/shipment_data.dart';
import 'columns_card.dart';
import 'upload_data.dart';

/// ملف واحد: ما الجاهز فيه، وما المرفوض وسببه، ثم ضغطة تنشئ الجاهز
class UploadScreen extends ConsumerStatefulWidget {
  const UploadScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<UploadScreen> createState() => _UploadScreenState();
}

class _UploadScreenState extends ConsumerState<UploadScreen> with Submitting {
  bool _withDoubtful = false;

  /// أثناء الإنشاء
  UploadProgress? _progress;

  String get _path => '$uploadsPath/${widget.id}';

  Future<void> _read(Map<UploadField, int> columns, {required bool inThousands}) async {
    await submit(
      () => ref.read(apiProvider).put('$_path/columns', {
        'columns': [
          for (final MapEntry(key: field, value: column) in columns.entries)
            {'field': field.code, 'column': column},
        ],
        'inThousands': inThousands,
      }),
    );
    _refresh();
  }

  void _refresh() => ref
    ..invalidate(uploadProvider(widget.id))
    ..invalidate(uploadsProvider);

  /// دفعة بعد دفعة، فيرى أين وصل. وإذا انقطع يكمل من حيث وقف
  Future<void> _create() async {
    await submit(() async {
      UploadProgress progress;
      do {
        progress = UploadProgress.fromJson(
          await ref.read(apiProvider).post('$_path/create', {'withDoubtful': _withDoubtful}),
        );
        if (!mounted) return;
        setState(() {
          _progress = progress;
          // وافق على ما رآه، وقد نجد غيره أثناء الإنشاء
          _withDoubtful = false;
        });
      } while (progress.left > 0);
    });
    if (!mounted) return;
    setState(() => _progress = null);
    _refresh();
    refreshShipments(ref);
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(uploadProvider(widget.id));
    final upload = state.value;
    return AppScreen(
      title: upload?.name ?? 'ملف الشحنات',
      subtitle: upload?.storeName,
      onBack: () => context.go('/uploads'),
      actions: [
        if ((upload?.refused ?? 0) > 0) DownloadAction('my-upload', filters: {'id': widget.id}),
      ],
      onRefresh: () => ref.refresh(uploadProvider(widget.id).future),
      footer: upload == null ? const [] : _footer(upload),
      children: [
        Loaded(
          state,
          onRetry: () => ref.invalidate(uploadProvider(widget.id)),
          builder: (upload) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: _body(upload),
          ),
        ),
      ],
    );
  }

  List<Widget> _footer(Upload upload) {
    final count = upload.ready + (_withDoubtful ? upload.doubtful : 0);
    final progress = _progress;
    return [
      if (progress != null) Missing('أُنشئت ${formatNumber(progress.created)}، ونكمل الباقي'),
      if (count > 0)
        AppButton(
          upload.created == 0
              ? 'أنشئ الجاهزة: ${formatNumber(count)}'
              : 'أكمل الباقي: ${formatNumber(count)}',
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: _create,
        )
      else if (upload.created > 0 && ref.watch(nowProvider).can(MemberPower.shipmentsHandover))
        AppButton(
          'اطبعها واطلب المندوب',
          icon: LucideIcons.printer,
          onPressed: () =>
              context.push(upload.storeId == null ? '/batch' : '/batch?store=${upload.storeId}'),
        ),
    ];
  }

  List<Widget> _body(Upload upload) {
    final columns = ColumnsCard(
      upload,
      onChange: isBusy ? null : (columns) => _read(columns, inThousands: upload.inThousands),
    );
    final notice = failureNotice;
    if (upload.missing.isNotEmpty) {
      return [
        const Notice('لم نعرف بعض أعمدة ملفك. اختر عمود كل واحد', tone: Tone.warn),
        ?notice,
        columns,
      ];
    }
    return [
      _Result(upload),
      ?notice,
      if (upload.asksThousands && upload.created == 0)
        AppCard.rows([
          YesNoRow(
            'المبالغ مكتوبة بالألف',
            note: '45 في ملفك تعني 45,000',
            isOn: upload.inThousands,
            onChange: isBusy
                ? null
                : (inThousands) => _read({
                    for (final UploadColumn(:field, :column) in upload.columns) field: column,
                  }, inThousands: inThousands),
          ),
        ]),
      if (upload.doubtful > 0)
        AppCard.rows([
          YesNoRow(
            'أنشئ المكررة أيضاً: ${formatNumber(upload.doubtful)}',
            note: 'هاتفها ومبلغها مثل شحنة قريبة',
            isOn: _withDoubtful,
            onChange: isBusy ? null : (isOn) => setState(() => _withDoubtful = isOn),
          ),
          ..._rows(upload.doubtfulRows, upload.doubtful),
        ]),
      if (upload.refused > 0) ...[
        SectionTitle('تحتاج تصحيحاً: ${formatNumber(upload.refused)}'),
        AppCard.rows(_rows(upload.refusedRows, upload.refused)),
      ],
      if (upload.created == 0) Disclosure('الأعمدة كما قرأناها', children: [columns]),
    ];
  }

  List<Widget> _rows(List<UploadRow> rows, int all) => [
    for (final UploadRow(:line, :name, :phone, :text) in rows)
      LineRow(
        title: name ?? phone ?? 'بلا اسم ولا هاتف',
        detail: text,
        note: 'السطر ${formatNumber(line)}',
      ),
    if (all > rows.length)
      LineRow(title: 'و${formatNumber(all - rows.length)} غيرها', note: 'نزّل الملف لتراها كلها'),
  ];
}

class _Result extends StatelessWidget {
  const _Result(this.upload);
  final Upload upload;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    if (upload.created > 0)
      LineRow(
        title: 'أُنشئت: ${formatNumber(upload.created)}',
        mark: const Dot(Tone.good),
        onTap: () => context.go('/orders'),
      ),
    if (upload.ready > 0 || upload.created == 0)
      LineRow(
        title: 'جاهزة: ${formatNumber(upload.ready)} من ${formatNumber(upload.rows)}',
        note: upload.withoutArea == 0
            ? null
            : 'منطقتها غير معروفة: ${formatNumber(upload.withoutArea)}. نحددها نحن، ثم تظهر أجرتها',
        mark: Dot(upload.ready > 0 ? Tone.good : Tone.bad),
      ),
  ]);
}
