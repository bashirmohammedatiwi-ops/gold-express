import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/order_screen.dart';
import 'paper_check.dart';

const papersPath = '/papers';

bool mayCheckPapers(MemberNow now) =>
    now.can(MemberPower.shipmentsCreate) || now.can(MemberPower.shipmentsHandover);

/// لا تتبع قائمة أوراق مؤقتة المستخدم إلى عضوية أخرى.
class PapersScreen extends ConsumerWidget {
  const PapersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!mayCheckPapers(now)) {
      return AppScreen(
        title: 'طابق أوراق الوصولات',
        onBack: () => backToOrders(context),
        children: const [Notice('مطابقة الأوراق لمن يجهّز الطلبات أو يضيفها.', tone: Tone.neutral)],
      );
    }
    return _Check(now, key: ValueKey(now.memberId));
  }
}

class _Check extends ConsumerStatefulWidget {
  const _Check(this.member, {super.key});
  final MemberNow member;

  @override
  ConsumerState<_Check> createState() => _CheckState();
}

class _CheckState extends ConsumerState<_Check> with Submitting {
  final _text = TextEditingController();
  int? _storeId;
  List<PaperRow>? _rows;
  bool _scanning = false;
  bool _issues = false;
  int get _count =>
      _text.text.split(RegExp(r'\r\n?|\n')).where((line) => line.trim().isNotEmpty).length;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<String> _add(String code) async {
    if (!mounted || !_scanning || isBusy) return 'انتهى المسح';
    final next = code.trim();
    if (next.isEmpty || next.length > 120 || next.contains(RegExp(r'[\r\n]'))) {
      throw const ApiFailure(400, 'invalid_code', 'امسح رقم وصل واحداً فقط');
    }
    if (_count >= maxPapers) {
      throw const ApiFailure(400, 'paper_input', 'اكتملت الدفعة. ارجع للقائمة وطابقها.');
    }
    final before = _text.text.trimRight();
    setState(() => _text.text = before.isEmpty ? next : '$before\n$next');
    return 'أُضيف للقائمة · $_count من $maxPapers';
  }

  Future<void> _match() async {
    FocusScope.of(context).unfocus();
    final input = _text.text;
    final store = _storeId;
    await submit(() async {
      final rows = await checkPapers(ref.read(apiProvider), input, storeId: store);
      if (!mounted ||
          _storeId != store ||
          _text.text != input ||
          ref.read(workplaceProvider) != widget.member.memberId) {
        return;
      }
      setState(() {
        _rows = rows;
        _issues = false;
      });
    });
  }

  void _close() {
    if (_scanning || _rows != null) {
      setState(() {
        _scanning = false;
        _rows = null;
      });
    } else {
      backToOrders(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    final count = _count;
    final stores = widget.member.stores;
    final valid = count > 0 && count <= maxPapers;
    final Widget screen;
    if (_scanning) {
      screen = AppScreen(
        title: 'مسح الوصولات',
        isBlue: true,
        onBack: _close,
        footer: [AppButton('راجع القائمة ($count)', onPressed: _close, kind: ButtonKind.gold)],
        children: [
          LabelReader(
            hint: 'امسح الأرقام بالتتابع. المطابقة بعد مراجعة القائمة.',
            onRead: _add,
            mayWrite: true,
          ),
        ],
      );
    } else if (rows != null) {
      final matched = rows.where((row) => row.status == PaperStatus.matched).length;
      final issues = rows.length - matched;
      final shown = _issues
          ? rows.where((row) => row.status != PaperStatus.matched).toList()
          : rows;
      screen = AppScreen(
        title: 'نتيجة المطابقة',
        onBack: _close,
        footer: [AppButton('عدّل القائمة', kind: ButtonKind.plain, onPressed: _close)],
        sliver: SliverList.builder(
          itemCount: shown.length,
          itemBuilder: (_, index) => Padding(
            padding: const EdgeInsets.only(bottom: 9),
            child: _Result(shown[index], canOpen: widget.member.can(MemberPower.shipmentsRead)),
          ),
        ),
        children: [
          Text('$matched مطابق من ${rows.length}', style: Texts.title),
          if (issues > 0)
            ChoiceChips<bool>(
              chosen: _issues,
              options: [(false, 'كل الوصولات'), (true, 'للمراجعة ($issues)')],
              onChoose: (v) => setState(() => _issues = v),
            ),
        ],
      );
    } else {
      screen = AppScreen(
        title: 'طابق أوراق الوصولات',
        onBack: _close,
        footer: [
          AppButton(
            'طابق الوصولات ($count)',
            isBusy: isBusy,
            kind: ButtonKind.gold,
            onPressed: valid && !isBusy ? _match : null,
          ),
        ],
        children: [
          const Text('طابق أرقام الورق مع طلباتك. لا يتغير شيء فيها.'),
          if (stores.length > 1)
            IgnorePointer(
              ignoring: isBusy,
              child: ChoiceChips<int?>(
                options: [(null, 'كل المتاجر'), for (final store in stores) (store.id, store.name)],
                chosen: _storeId,
                onChoose: (id) => setState(() {
                  _storeId = id;
                  failure = null;
                }),
              ),
            ),
          AppButton(
            'امسح بالكاميرا',
            kind: ButtonKind.plain,
            icon: LucideIcons.scanBarcode,
            onPressed: isBusy || count >= maxPapers
                ? null
                : () {
                    FocusScope.of(context).unfocus();
                    setState(() {
                      _scanning = true;
                      failure = null;
                    });
                  },
          ),
          IgnorePointer(
            ignoring: isBusy,
            child: AppField(
              'أرقام الوصولات',
              controller: _text,
              lines: 5,
              hint: 'اكتب أو الصق كل رقم في سطر',
              onChanged: (_) => setState(() => failure = null),
              error: count > maxPapers
                  ? 'الحد $maxPapers وصلاً في الدفعة الواحدة'
                  : errorOf('codes'),
            ),
          ),
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            children: [
              Text('$count من $maxPapers', style: Texts.small),
              if (count > 0)
                AppButton(
                  'امسح القائمة',
                  kind: ButtonKind.quiet,
                  isSmall: true,
                  onPressed: isBusy
                      ? null
                      : () => setState(() {
                          _text.clear();
                          failure = null;
                        }),
                ),
            ],
          ),
          ?failureNotice,
          if (errorOf('storeId') case final message?) Notice(message, tone: Tone.bad),
        ],
      );
    }
    return PopScope(
      canPop: !_scanning && rows == null,
      onPopInvokedWithResult: (didPop, result) {
        if (!didPop) _close();
      },
      child: screen,
    );
  }
}

class _Result extends StatelessWidget {
  const _Result(this.row, {required this.canOpen});
  final PaperRow row;
  final bool canOpen;

  @override
  Widget build(BuildContext context) {
    final (label, tone) = switch (row.status) {
      PaperStatus.matched => ('مطابق', PillTone.good),
      PaperStatus.duplicate => ('مكرر من سطر ${row.first}', PillTone.moving),
      PaperStatus.many => ('أكثر من تطابق', PillTone.moving),
      PaperStatus.unknown => ('غير معروف', PillTone.bad),
    };
    final number = row.number;
    return AppCard(
      children: [
        Wrap(
          spacing: 10,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('سطر ${row.line}', style: Texts.small),
            Pill(label, tone: tone),
          ],
        ),
        Text(
          row.code,
          style: Texts.strong,
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.right,
        ),
        if (canOpen && number != null && row.status == PaperStatus.matched)
          AppButton(
            'افتح الطلب $number',
            kind: ButtonKind.quiet,
            isSmall: true,
            onPressed: () => context.push('/orders/$number'),
          ),
      ],
    );
  }
}
