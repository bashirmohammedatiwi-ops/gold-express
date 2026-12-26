// dart format off
// ignore_for_file: type=lint
// يكتبه packages/shared/scripts/to-dart.ts من عقود السيرفر. لا يُعدّل باليد.
const inviteHours = 48;
const discountPerShipment = 10000;
const discountPerDay = 100000;

enum MemberPower {
  feeRead('fee.read', 'رؤية الأجرة'),
  amountApprove('amount.approve', 'الموافقة على المبلغ والتسليم الجزئي'),
  claimsOpen('claims.open', 'فتح المطالبات'),
  exportsDownload('exports.download', 'تنزيل الملفات'),
  moneyUse('money.use', 'المال: يرى مال كل المتاجر ويطلبه'),
  teamManage('team.manage', 'إدارة الفريق'),
  shipmentsCreate('shipments.create', ''),
  shipmentsHandover('shipments.handover', ''),
  changesRequest('changes.request', ''),
  ticketsOpen('tickets.open', ''),
  accountOwn('account.own', ''),
  unknown('', '');
  const MemberPower(this.code, this.label);
  final String code;
  final String label;
  static MemberPower of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum MemberJob {
  owner('owner', 'صاحب الحساب', 'كل شيء في الحساب', '', [MemberPower.shipmentsCreate, MemberPower.shipmentsHandover, MemberPower.changesRequest, MemberPower.ticketsOpen, MemberPower.accountOwn], [MemberPower.feeRead, MemberPower.amountApprove, MemberPower.claimsOpen, MemberPower.exportsDownload, MemberPower.moneyUse, MemberPower.teamManage]),
  storeManager('store_manager', 'مدير متجر', 'كل عمل الشحنات في متاجره، والموافقة على المبلغ ضمن حده، وإدارة موظفي متاجره', 'رؤية الكشوف والرصيد، وطلب المال، وقبول التعويض', [MemberPower.shipmentsCreate, MemberPower.shipmentsHandover, MemberPower.changesRequest, MemberPower.ticketsOpen], [MemberPower.feeRead, MemberPower.amountApprove, MemberPower.claimsOpen, MemberPower.teamManage]),
  orderEntry('order_entry', 'إدخال الطلبات', 'إنشاء الشحنات، وتعديلها وإلغاؤها قبل الاستلام، والتتبع', 'الموافقة على مبلغ، ورؤية الأجرة والكشوف', [MemberPower.shipmentsCreate], []),
  packing('packing', 'تجهيز وتسليم', 'طباعة الملصقات، وطلب الاستلام، وتأكيد العدد مع المندوب، واستلام الرواجع', 'إنشاء شحنة أو تغييرها، ورؤية الكشوف', [MemberPower.shipmentsHandover], []),
  customerService('customer_service', 'خدمة الزبائن', 'التتبع، وطلب تغيير الموعد أو العنوان، والتذاكر', 'تغيير المبلغ، ورؤية الأجرة والكشوف', [MemberPower.changesRequest, MemberPower.ticketsOpen], []),
  accountant('accountant', 'محاسب', 'يرى مال كل المتاجر ويطلبه، ويعترض على سطر في الكشف، ويجيب على مبلغ التعويض', 'إنشاء شحنة، والموافقة على مبلغ، وتغيير جهة الدفع', [], [MemberPower.moneyUse, MemberPower.feeRead, MemberPower.exportsDownload]),
  viewer('viewer', 'مطّلع', 'رؤية شحنات متاجره', 'أي تغيير', [], []),
  unknown('', '', '', '', [], []);
  const MemberJob(this.code, this.label, this.can, this.cannot, this.fixed, this.optional);
  final String code;
  final String label;
  final String can;
  final String cannot;
  final List<MemberPower> fixed;
  final List<MemberPower> optional;
  static MemberJob of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

class ErrorBody {
  const ErrorBody({required this.code, required this.message, required this.fields});
  factory ErrorBody.fromJson(Map<String, dynamic> json) => ErrorBody(
    code: json['code'] as String,
    message: json['message'] as String,
    fields: json['fields'] == null ? null : {for (final MapEntry(:key, :value) in (json['fields'] as Map<String, dynamic>).entries) key: value as String},
  );
  final String code;
  final String message;
  final Map<String, String>? fields;
}

class MemberLogin {
  const MemberLogin({required this.needsCode});
  factory MemberLogin.fromJson(Map<String, dynamic> json) => MemberLogin(
    needsCode: json['needsCode'] as bool,
  );
  final bool needsCode;
}

class MemberStore {
  const MemberStore({required this.id, required this.name});
  factory MemberStore.fromJson(Map<String, dynamic> json) => MemberStore(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
  );
  final int id;
  final String name;
}

class MemberPlace {
  const MemberPlace({required this.memberId, required this.merchantName, required this.job});
  factory MemberPlace.fromJson(Map<String, dynamic> json) => MemberPlace(
    memberId: (json['memberId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    job: MemberJob.of(json['job'] as String),
  );
  final int memberId;
  final String merchantName;
  final MemberJob job;
}

class MemberInvite {
  const MemberInvite({required this.memberId, required this.merchantName, required this.job, required this.endsAt});
  factory MemberInvite.fromJson(Map<String, dynamic> json) => MemberInvite(
    memberId: (json['memberId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    job: MemberJob.of(json['job'] as String),
    endsAt: json['endsAt'] as String,
  );
  final int memberId;
  final String merchantName;
  final MemberJob job;
  final String endsAt;
}

class MemberNow {
  const MemberNow({required this.memberId, required this.merchantName, required this.job, required this.fullName, required this.merchantId, required this.isMerchantActive, required this.powers, required this.allStores, required this.stores, required this.onlyOwn, required this.discountPerShipment, required this.discountPerDay});
  factory MemberNow.fromJson(Map<String, dynamic> json) => MemberNow(
    memberId: (json['memberId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    job: MemberJob.of(json['job'] as String),
    fullName: json['fullName'] as String,
    merchantId: (json['merchantId'] as num).toInt(),
    isMerchantActive: json['isMerchantActive'] as bool,
    powers: [for (final one in json['powers'] as List<dynamic>) MemberPower.of(one as String)],
    allStores: json['allStores'] as bool,
    stores: [for (final one in json['stores'] as List<dynamic>) MemberStore.fromJson(one as Map<String, dynamic>)],
    onlyOwn: json['onlyOwn'] as bool,
    discountPerShipment: (json['discountPerShipment'] as num).toInt(),
    discountPerDay: (json['discountPerDay'] as num).toInt(),
  );
  final int memberId;
  final String merchantName;
  final MemberJob job;
  final String fullName;
  final int merchantId;
  final bool isMerchantActive;
  final List<MemberPower> powers;
  final bool allStores;
  final List<MemberStore> stores;
  final bool onlyOwn;
  final int discountPerShipment;
  final int discountPerDay;
}

class MemberMe {
  const MemberMe({required this.phone, required this.places, required this.invites, required this.current});
  factory MemberMe.fromJson(Map<String, dynamic> json) => MemberMe(
    phone: json['phone'] as String,
    places: [for (final one in json['places'] as List<dynamic>) MemberPlace.fromJson(one as Map<String, dynamic>)],
    invites: [for (final one in json['invites'] as List<dynamic>) MemberInvite.fromJson(one as Map<String, dynamic>)],
    current: json['current'] == null ? null : MemberNow.fromJson(json['current'] as Map<String, dynamic>),
  );
  final String phone;
  final List<MemberPlace> places;
  final List<MemberInvite> invites;
  final MemberNow? current;
}

enum TeamMemberState {
  active('active'),
  invited('invited'),
  inviteEnded('invite_ended'),
  stopped('stopped'),
  unknown('');
  const TeamMemberState(this.code);
  final String code;
  static TeamMemberState of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum TeamMemberStopReason {
  team('team'),
  support('support'),
  idle('idle'),
  unknown('');
  const TeamMemberStopReason(this.code);
  final String code;
  static TeamMemberStopReason of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

class TeamMember {
  const TeamMember({required this.id, required this.fullName, required this.phone, required this.job, required this.powers, required this.allStores, required this.stores, required this.onlyOwn, required this.discountPerShipment, required this.discountPerDay, required this.state, required this.stopReason, required this.lastSeenAt, required this.canManage});
  factory TeamMember.fromJson(Map<String, dynamic> json) => TeamMember(
    id: (json['id'] as num).toInt(),
    fullName: json['fullName'] as String,
    phone: json['phone'] as String,
    job: MemberJob.of(json['job'] as String),
    powers: [for (final one in json['powers'] as List<dynamic>) MemberPower.of(one as String)],
    allStores: json['allStores'] as bool,
    stores: [for (final one in json['stores'] as List<dynamic>) MemberStore.fromJson(one as Map<String, dynamic>)],
    onlyOwn: json['onlyOwn'] as bool,
    discountPerShipment: (json['discountPerShipment'] as num).toInt(),
    discountPerDay: (json['discountPerDay'] as num).toInt(),
    state: TeamMemberState.of(json['state'] as String),
    stopReason: json['stopReason'] == null ? null : TeamMemberStopReason.of(json['stopReason'] as String),
    lastSeenAt: json['lastSeenAt'] == null ? null : json['lastSeenAt'] as String,
    canManage: json['canManage'] as bool,
  );
  final int id;
  final String fullName;
  final String phone;
  final MemberJob job;
  final List<MemberPower> powers;
  final bool allStores;
  final List<MemberStore> stores;
  final bool onlyOwn;
  final int discountPerShipment;
  final int discountPerDay;
  final TeamMemberState state;
  final TeamMemberStopReason? stopReason;
  final String? lastSeenAt;
  final bool canManage;
}

class Team {
  const Team({required this.members, required this.jobs, required this.stores});
  factory Team.fromJson(Map<String, dynamic> json) => Team(
    members: [for (final one in json['members'] as List<dynamic>) TeamMember.fromJson(one as Map<String, dynamic>)],
    jobs: [for (final one in json['jobs'] as List<dynamic>) MemberJob.of(one as String)],
    stores: [for (final one in json['stores'] as List<dynamic>) MemberStore.fromJson(one as Map<String, dynamic>)],
  );
  final List<TeamMember> members;
  final List<MemberJob> jobs;
  final List<MemberStore> stores;
}

class TeamLog {
  const TeamLog({required this.id, required this.at, required this.actorName, required this.action, required this.title, required this.entityLabel});
  factory TeamLog.fromJson(Map<String, dynamic> json) => TeamLog(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    actorName: json['actorName'] == null ? null : json['actorName'] as String,
    action: json['action'] as String,
    title: json['title'] as String,
    entityLabel: json['entityLabel'] == null ? null : json['entityLabel'] as String,
  );
  final int id;
  final String at;
  final String? actorName;
  final String action;
  final String title;
  final String? entityLabel;
}

class TeamLogPage {
  const TeamLogPage({required this.items, required this.nextCursor});
  factory TeamLogPage.fromJson(Map<String, dynamic> json) => TeamLogPage(
    items: [for (final one in json['items'] as List<dynamic>) TeamLog.fromJson(one as Map<String, dynamic>)],
    nextCursor: json['nextCursor'] == null ? null : (json['nextCursor'] as num).toInt(),
  );
  final List<TeamLog> items;
  final int? nextCursor;
}
