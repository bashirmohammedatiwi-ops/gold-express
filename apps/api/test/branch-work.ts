import { randomUUID } from "node:crypto";
import type { CourierDay, CourierRow, Scan, ScanKind, Shipment } from "@dahab/shared";
import { createWorld, type Person } from "./world.ts";

/** يوم عمل في فرعين: النجف يرسل، والبصرة توصل. لاختبارات المخزن والرحلات والمندوبين */
export async function createBranchWork(options?: Parameters<typeof createWorld>[0]) {
  const w = await createWorld(options);
  const add = (role: string, branch: { id: number }) =>
    w.addPerson(role, "branch", { branchId: branch.id });
  const people = {
    najafDriver: await add("courier", w.najaf),
    courier: await add("courier", w.basra),
    courier2: await add("courier", w.basra),
  };
  const admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  const najafStore = await w.signIn(await add("operations", w.najaf));
  const store = await w.signIn(await add("operations", w.basra));
  const witness = await w.signIn(await add("accountant", w.basra));
  const manager = await w.signIn(await add("branch_manager", w.basra));
  const supervisor = await w.signIn(await add("supervisor", w.basra));
  const mosulManager = await w.signIn(await add("branch_manager", w.mosul));
  const courier = await w.signIn(people.courier);
  const courier2 = await w.signIn(people.courier2);

  const area = async (name: string, governorate: string, branch: { id: number }) =>
    (
      await w.must<{ id: number }>(admin, "POST", "/api/areas", {
        governorate,
        name,
        isCenter: true,
        branchId: branch.id,
      })
    ).id;
  const areas = {
    ashar: await area("العشار", "basra", w.basra),
    zubair: await area("الزبير", "basra", w.basra),
    mosul: await area("الزهور", "nineveh", w.mosul),
  };
  for (const governorate of ["basra", "nineveh"]) {
    await w.must(admin, "POST", "/api/prices", {
      priceListId: null,
      originBranchId: null,
      governorate,
      isCenter: true,
      fee: 5000,
      effectiveFrom: null,
    });
  }
  const merchant = async (name: string, phone: string) =>
    (
      await w.must<{ id: number }>(admin, "POST", "/api/merchants", {
        name,
        phone,
        branchId: w.najaf.id,
        address: null,
        goodsType: null,
        allowOpen: false,
      })
    ).id;
  const shop = await merchant("متجر ليان", "07801111111");
  const shop2 = await merchant("دار الأناقة", "07802222222");

  const create = async (over: object = {}): Promise<string> =>
    (
      await w.must<Shipment>(najafStore, "POST", "/api/shipments", {
        requestId: randomUUID(),
        merchantId: shop,
        storeId: null,
        reference: null,
        recipientName: "أم حسين",
        recipientPhone: "07701234567",
        recipientPhone2: null,
        governorate: "basra",
        areaId: areas.ashar,
        address: "قرب الجسر",
        codAmount: 50_000,
        declaredValue: null,
        pieces: 1,
        description: null,
        notes: null,
        allowOpen: false,
        ...over,
      })
    ).number;
  /** كأنها وصلت المخزن منذ قليل، بلا إعادة رحلتها في كل اختبار */
  const stored = async (over: object = {}, branch = w.basra): Promise<string> => {
    const number = await create(over);
    await w.owner.query(
      `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
       where number = $2`,
      [branch.id, number],
    );
    return number;
  };
  const act = (cookie: string, number: string, operation: string, over: object = {}) =>
    w.call(cookie, "POST", `/api/shipments/${number}/operations`, {
      requestId: randomUUID(),
      operation,
      ...over,
    });
  const mustAct = async (cookie: string, number: string, operation: string, over: object = {}) => {
    const res = await act(cookie, number, operation, over);
    if (res.statusCode !== 200) throw new Error(`${operation}: ${res.body}`);
  };
  /** كتب المندوب الرمز الذي وصل الزبون، فيُقبل تسليم الغالية وما لا نقد فيها */
  const proveDoor = (...numbers: string[]) =>
    w.owner.query(
      `insert into delivery_codes
         (shipment_id, courier_id, way, code_hash, issued_by, issued_by_name, expires_at, used_at)
       select id, holder_user_id, 'customer', 'x', holder_user_id, 'مندوب', now(), now()
       from shipments where number = any($1)`,
      [numbers],
    );

  /** التاجر طلبها راجعة في اتصال مسجل */
  const confirmReturn = (cookie: string, number: string) =>
    w.must(cookie, "POST", `/api/shipments/${number}/calls`, {
      requestId: randomUUID(),
      party: "merchant",
      result: "merchant_return",
      postponedTo: null,
      phone: null,
      note: null,
    });
  const get = (number: string) => w.must<Shipment>(admin, "GET", `/api/shipments/${number}`);

  const openSession = async (
    cookie: string,
    kind: ScanKind,
    subject: object = {},
    branch = w.basra,
  ) =>
    (
      await w.must<{ id: number }>(cookie, "POST", "/api/scan-sessions", {
        kind,
        branchId: branch.id,
        ...subject,
      })
    ).id;
  /** يفتح العمل ويمسح، ويعيد نتيجة آخر مسحة */
  const scanAll = async (
    cookie: string,
    kind: ScanKind,
    numbers: string[],
    subject: object = {},
    branch = w.basra,
  ): Promise<Scan> => {
    const session = await openSession(cookie, kind, subject, branch);
    let last: Scan | undefined;
    for (const number of numbers) last = (await w.scan(cookie, session, number)).scan;
    if (!last) throw new Error("nothing to scan");
    return last;
  };
  const goOut = (person: Person, ...numbers: string[]) =>
    scanAll(store, "go_out", numbers, { courierId: person.id });

  const day = (person: Person) =>
    w.must<CourierDay>(witness, "GET", `/api/couriers/${person.id}/day`);
  const accept = async (person: Person) => {
    const { offer } = await day(person);
    return w.must<CourierDay>(witness, "POST", `/api/couriers/${person.id}/day/accept`, {
      count: offer.fresh + offer.kept,
      amount: offer.amount,
    });
  };
  /** يؤكد العدد كما يراه أمامه */
  const closeDay = async (person: Person, cookie = witness) => {
    const { held } = await day(person);
    const kept = held.filter(({ isKept, isShown }) => isKept || isShown).length;
    return w.call(cookie, "POST", `/api/couriers/${person.id}/day/close`, { note: null, kept });
  };
  const rowOf = async (person: Person) => {
    const rows = await w.must<CourierRow[]>(witness, "GET", `/api/couriers?branchId=${w.basra.id}`);
    const row = rows.find(({ courierId }) => courierId === person.id);
    if (!row) throw new Error("courier not listed");
    return row;
  };
  /** يعيد كل ما حدث أياماً إلى الوراء، كأن الليالي مرت */
  const passDays = async (days: number) => {
    const back = `- interval '${days} days'`;
    await w.owner.query(`update shipments set went_out_at = went_out_at ${back},
      status_changed_at = status_changed_at ${back},
      listed_at = listed_at ${back}, kept_at = kept_at ${back},
      attempt_failed_at = attempt_failed_at ${back}, not_reached_at = not_reached_at ${back},
      postponed_to = postponed_to - ${days}`);
    // يومان متتاليان لمندوب واحد: لا يمر أحدهما بمكان الآخر وهو ينتقل
    await w.owner.query("update courier_days set day = day - 10000");
    await w.owner.query(`update courier_days set day = day + 10000 - ${days},
      started_at = started_at ${back}, accepted_at = accepted_at ${back},
      closed_at = closed_at ${back}`);
    await w.owner.query(`update scan_sessions set created_at = created_at ${back}`);
  };

  return {
    ...w,
    people,
    cookies: {
      admin,
      najafStore,
      store,
      witness,
      manager,
      supervisor,
      mosulManager,
      courier,
      courier2,
    },
    areas,
    shop,
    shop2,
    create,
    stored,
    act,
    mustAct,
    proveDoor,
    confirmReturn,
    get,
    openSession,
    scanAll,
    goOut,
    day,
    accept,
    closeDay,
    rowOf,
    passDays,
  };
}
export type BranchWork = Awaited<ReturnType<typeof createBranchWork>>;
export const inDays = (days: number): string =>
  new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Asia/Baghdad",
  });
