/**
 * يوم عمل عشوائي بالمال: أشخاص مختلفون يفعلون ما تسمح به الشاشات، ومرة يضغطون مرتين،
 * ومرة يسبقهم غيرهم، ومرة يطلبون ما ليس لهم. البذرة نفسها تعيد الخطوات نفسها.
 *
 * ما في كل صندوق وجيب محسوب هنا من الطلبات الناجحة وحدها، ثم يُقارن بالدفتر. فلا يكفي أن
 * يتساوى الدفتر مع نفسه: يجب أن يساوي نقداً يمكن عدّه باليد.
 */
import { randomUUID } from "node:crypto";
import {
  type AdvanceDetail,
  type CaseDetail,
  type ChargeDetail,
  LEDGER_CHECK_CODES,
  notesOf,
  type PayoutDetail,
  type TakeBackOffer,
  type TransferDetail,
} from "@dahab/shared";
import type { InjectOptions } from "fastify";
import { checksSince } from "../src/modules/ledger-checks/checks.ts";
import { type BranchWork, createBranchWork, inDays } from "./branch-work.ts";
import { giveTo, startCarrier } from "./carrier.ts";
import { createMerchantApp, type Device } from "./merchant-app.ts";
import { putInBox, resetMoney } from "./money.ts";
import type { Person } from "./world.ts";

interface Employee extends Person {
  name: string;
  cookie: string;
  /** null من الإدارة العامة */
  branchId: number | null;
}
interface Shop {
  id: number;
  storeId: number;
  owner: Device;
}
type Answer = Awaited<ReturnType<BranchWork["call"]>>;
/** أين تغيّر النقد وبكم: صندوق، أو جيب مندوب، أو طريق */
type Moves = [place: string, change: number][];
interface Request {
  by: Employee;
  path: string;
  body?: object;
}
interface Try extends Request {
  /** ما يتحرك من النقد إذا قُبل. تُحسب مرة واحدة ولو قُبل الطلب مرتين */
  moves?: (answer: Answer) => Moves | Promise<Moves>;
  /** ليس من حقه الآن، فيجب أن يُرفض */
  isForbidden?: boolean;
}
type Step = () => Promise<Try | null>;

const boxOf = (branchId: number | null, userId: string | null) => `box ${branchId ?? 0} ${userId}`;
const pocketOf = (userId: string | null) => `pocket ${userId}`;
const roadOf = (userId: string | null) => `road ${userId}`;
const NOTE = "سبب مكتوب";
/** أصغر ورقة نقد */
const STEP = 250;

/** أرقام تبدو عشوائية، والبذرة نفسها تعطيها نفسها */
export function dice(seed: number) {
  let state = seed;
  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
  const below = (count: number) => Math.floor(next() * count);
  const pick = <T>(items: readonly T[]): T => {
    const item = items[below(items.length)];
    if (item === undefined) throw new Error("nothing to pick from");
    return item;
  };
  const chance = (share: number) => next() < share;
  /** مبلغ يمكن دفعه بالورق، من صفر إلى هذا الحد */
  const money = (most: number) => below(Math.floor(most / STEP) + 1) * STEP;
  /** صحيح في أكثر المرات، وناقص أو زائد في غيرها */
  const count = (right: number) => {
    if (chance(0.65)) return right;
    const off = pick([STEP, 1000, 5000, 25_000]);
    return Math.max(0, chance(0.6) ? right - off : right + off);
  };
  return { below, pick, chance, money, count };
}

export async function createMoneyWalk() {
  const w = await createBranchWork();
  const { rows: columns } = await w.owner.query<{ name: string; kept: string }>(
    `select table_name as name, string_agg(quote_ident(column_name), ',' order by ordinal_position) as kept
     from information_schema.columns where table_schema = 'public' and table_name = any($1)
     group by table_name`,
    [WATCHED],
  );
  /** بصمة كل ما فيه مال. ما رُفض لا يغيّرها */
  const seal = `select ${columns
    .map(
      ({ name, kept }) =>
        `(select md5(coalesce(string_agg((t.*)::text, ';' order by t.id), '')) from (select ${kept} from ${name}) t) as ${name}`,
    )
    .join(", ")}`;

  const inBasra = { branchId: w.basra.id };
  const hire = async (role: string, branchId: number | null): Promise<Employee> => {
    const person =
      branchId === null
        ? await w.addPerson(role, "company")
        : await w.addPerson(role, "branch", { branchId });
    return { ...person, name: role, branchId, cookie: await w.signIn(person) };
  };
  const desk = async (role: string) => hire(role, w.basra.id);
  const cashiers = [await desk("accountant"), await desk("accountant"), await desk("accountant")];
  const managers = [await desk("branch_manager"), await desk("branch_manager")];
  const supervisor = await desk("supervisor");
  const support = await desk("support");
  const store = await desk("operations");
  const admins = [await hire("hq_admin", null), await hire("hq_admin", null)];
  const treasurers = [await hire("accountant", null), await hire("accountant", null)];
  const southern = await w.addPerson("region_manager", "region", { regionId: w.south.id });
  const region: Employee = {
    ...{ ...southern, name: "region_manager", branchId: -1 },
    cookie: await w.signIn(southern),
  };
  const najafStore: Employee = { ...store, cookie: w.cookies.najafStore, branchId: w.najaf.id };
  const couriers: Employee[] = [
    { ...w.people.courier, name: "courier", ...inBasra, cookie: w.cookies.courier },
    { ...w.people.courier2, name: "courier", ...inBasra, cookie: w.cookies.courier2 },
  ];
  const staff = [...cashiers, ...managers, supervisor, support, store, region];
  const everyone = [...staff, ...admins, ...treasurers, ...couriers];
  /** من يفتح صفحات المال */
  const moneyPeople = [...cashiers, ...managers, region, ...admins, ...treasurers];

  const app = createMerchantApp(w);
  const shops: Shop[] = [];
  for (const phone of ["07806000001", "07806000002", "07806000003", "07806000004", "07806000005"]) {
    const { id } = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
      ...{ name: `متجر ${phone.slice(-1)}`, phone, branchId: w.basra.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    });
    const branch = await w.must<{ id: number }>(
      ...[w.cookies.admin, "POST" as const, `/api/merchants/${id}/stores`],
      { name: "فرع النجف", branchId: w.najaf.id, address: null },
    );
    shops.push({ id, storeId: branch.id, owner: await app.join(phone) });
  }
  await w.owner.query(
    "update merchants set allow_partial = true, created_at = now() - interval '60 days'",
  );
  // الرابع شريك: له نصيب من أجور الثالث، ويستلم مال الخامس
  const [, , third, partner, fifth] = shops.map(({ id }) => id);
  await w.must(w.cookies.admin, "PUT", `/api/merchants/${partner}/partner`, {
    ...{ pays: "merchant", requestsPerMinute: 60, isActive: true },
  });
  await w.owner.query(
    `insert into partner_links (partner_id, merchant_id, reference, name, status, decided_at, active_from)
     values ($1, $2, 'S-3', 'متجر 3', 'active', now(), now() - interval '1 day')`,
    [partner, third],
  );
  await w.owner.query(
    `insert into partner_commissions (partner_id, way, value, status, starts_at, reason, prepared_by,
       prepared_by_name, decided_by, decided_by_name, decided_at)
     values ($1, 'per_delivery', 1000, 'agreed', now() - interval '1 day', 'اتفاق', $2, 'أ', $3, 'ب', now())`,
    [partner, admins[0]?.id, admins[1]?.id],
  );
  await w.owner.query("update merchants set payee_id = $1 where id = $2", [partner, fifth]);
  const carrierId = await startCarrier(w, "manual");

  const one = async <T extends object>(
    sql: string,
    values: unknown[] = [],
  ): Promise<T | undefined> => (await w.owner.query<T>(sql, values)).rows[0];
  const all = async <T extends object>(sql: string, values: unknown[] = []): Promise<T[]> =>
    (await w.owner.query<T>(sql, values)).rows;

  /** خطوات بذرة واحدة، من دفتر نظيف */
  async function start(seed: number) {
    const roll = dice(seed);
    const cash = new Map<string, number>();
    const move = (place: string, change: number) =>
      cash.set(place, (cash.get(place) ?? 0) + change);
    const closed = new Set<number>();
    const counting = new Map<number, number>();
    /** أجرة دفعها من رفضها. نتيجة أخرى للشحنة قبل العدّ تلغيها */
    const doorFees = new Map<number, { courier: string | null; fee: number }>();
    const dropFee = (parcel: Parcel): Moves => {
      const paid = doorFees.get(parcel.id);
      doorFees.delete(parcel.id);
      return paid ? [[pocketOf(paid.courier), -paid.fee]] : [];
    };
    /** آخر الخطوات، لمن يقرأ لماذا فشلت البذرة */
    const story: string[] = [];
    const counts = { accepted: 0, refused: 0 };

    await w.owner.query(
      "truncate amount_requests, shipment_changes, unplaced_results, carrier_lines cascade",
    );
    await w.owner.query("delete from merchant_dues; delete from carrier_settlements");
    await resetMoney(w);
    await w.owner.query(
      `alter table company_limits disable trigger company_limits_no_change;
       delete from company_limits;
       alter table company_limits enable trigger company_limits_no_change`,
    );
    const { admin } = w.cookies;
    await w.must(admin, "PUT", "/api/work-rules", {
      ...{ branchId: null, daysOff: null },
      rules: {
        returnFee: 1000,
        courierCommission: 2000,
        payoutLimit: 200_000,
        branchFloat: 0,
        advanceHistory: 0,
      },
    });
    await w.must(admin, "PUT", "/api/early-pay-limit", { limit: 5_000_000 });
    await w.must(admin, "PUT", "/api/advance-limit", { limit: 5_000_000 });
    const [early, borrower] = shops as [Shop, Shop, Shop];
    const asked = await w.must<{ id: number }>(
      ...[w.cookies.manager, "POST" as const, `/api/merchants/${early.id}/early-pay`],
      { ceiling: 400_000, note: null },
    );
    await w.must(admin, "POST", `/api/early-pays/${asked.id}/approve`, {
      ...{ ceiling: 400_000, note: "تاجر نعرفه" },
    });
    await w.must(admin, "PUT", `/api/merchants/${borrower.id}/advance`, {
      ...{ ceiling: 300_000, note: "تاجر نعرفه" },
    });
    for (const [person, amount] of [
      [cashiers[0], 600_000],
      [cashiers[1], 200_000],
      [treasurers[0], 1_000_000],
    ] as const) {
      if (!person) continue;
      await putInBox(w, person.id, person.branchId, amount);
      move(boxOf(person.branchId, person.id), amount);
    }

    const fromBox = async ({ id, branchId }: Pick<Employee, "id" | "branchId">) =>
      Number(
        (
          await one<{ balance: string }>(
            "select balance from accounts where kind = 'cash_box' and user_id = $1 and branch_id is not distinct from $2",
            [id, branchId],
          )
        )?.balance ?? 0,
      );
    const holdsBox = (person: Employee) => person.branchId !== -1;

    /** ما يُنهي الورقة أقل من غيره، فلا تنتهي كلها قبل أن يتحرك مالها */
    const usually = <T extends string>(names: readonly T[], endings: readonly T[]): T => {
      const usual = names.filter((name) => !endings.includes(name));
      return roll.pick(usual.length > 0 && roll.chance(0.9) ? usual : names);
    };
    /** يفتح الورقة من له خطوة فيها الآن. ومرة من لا خطوة له، ليُجرّب المنع */
    async function openBy<T>(
      people: readonly Employee[],
      path: string,
      stepsOf: (file: T) => number,
    ) {
      const isAny = roll.chance(0.1);
      let left = [...people];
      while (left.length > 0) {
        const by = roll.pick(left);
        left = left.filter((one) => one !== by);
        const seen = await w.call(by.cookie, "GET", `/api/${path}`);
        if (seen.statusCode !== 200) continue;
        const file = seen.json<T>();
        if (isAny || stepsOf(file) > 0) return { by, file };
      }
      return null;
    }

    // ---------- الشحنات ----------
    const COD = [0, 3000, 5000, 5250, 25_000, 50_000, 50_000, 75_500, 120_000, 260_000];
    const parcels = (where: string, values: unknown[] = []) =>
      all<Parcel>(
        `select s.number, s.id, s.status, s.direction, s.cod_amount::int as cash, s.fee::int as fee,
           s.holder_user_id as holder, s.merchant_id as shop, s.pieces
         from shipments s where ${where} order by s.id`,
        values,
      );
    const someParcel = async (where: string, values: unknown[] = []) => {
      const found = await parcels(where, values);
      return found.length ? roll.pick(found) : null;
    };

    const newParcels: Step = async () => {
      const shop = roll.pick(shops);
      const amounts = Array.from({ length: roll.pick([1, 1, 1, 2, 3]) }, () => roll.pick(COD));
      const [first = 0, ...more] = amounts;
      return {
        by: najafStore,
        path: "shipments",
        body: {
          ...{ requestId: randomUUID(), merchantId: shop.id, storeId: shop.storeId },
          ...{ reference: null, recipientName: "أم حسين", recipientPhone: "07701234567" },
          ...{ recipientPhone2: null, governorate: "basra", areaId: w.areas.ashar },
          ...{ address: "قرب الجسر", codAmount: first, pieces: 3, description: null },
          ...{ declaredValue: roll.pick([null, 40_000]), notes: null, allowOpen: false },
          moreParcels: more.map((codAmount) => ({
            ...{ codAmount, declaredValue: null, pieces: 2, description: null },
          })),
        },
        // كأنها وصلت المخزن، بلا إعادة رحلتها
        moves: async () => {
          await w.owner.query(
            `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
             where status = 'new'`,
            [w.basra.id],
          );
          return [];
        },
      };
    };
    const goOut: Step = async () => {
      const courier = roll.pick(couriers);
      const ready = await parcels(
        "s.status = 'at_warehouse' and s.direction = 'forward' and s.current_branch_id = $1",
        [w.basra.id],
      );
      const session = await w.call(w.cookies.store, "POST", "/api/scan-sessions", {
        ...{ kind: "go_out", branchId: w.basra.id, courierId: courier.id },
      });
      if (session.statusCode >= 300) return null;
      const { id } = session.json<{ id: number }>();
      for (const { number } of ready.slice(0, 1 + roll.below(8)))
        await w.call(w.cookies.store, "POST", `/api/scan-sessions/${id}/scans`, {
          ...{ requestId: randomUUID(), code: number },
        });
      return null;
    };
    const withCourier = "s.status = 'out_for_delivery' and s.holder_user_id = any($1)";
    const courierIds = couriers.map(({ id }) => id);
    const courierOf = (id: string | null) =>
      couriers.find((one) => one.id === id) ?? roll.pick(couriers);
    const operation = (
      by: Employee,
      { number }: Parcel,
      name: string,
      over: object = {},
    ): Request => ({
      by,
      path: `shipments/${number}/operations`,
      body: { requestId: randomUUID(), operation: name, ...over },
    });

    const deliver: Step = async () => {
      const parcel = await someParcel(`${withCourier} and s.direction = 'forward'`, [courierIds]);
      if (!parcel) return null;
      await w.proveDoor(parcel.number);
      return {
        ...operation(courierOf(parcel.holder), parcel, "deliver"),
        moves: async () => {
          // كما يثبته الهاتف بالموقع والصورة، فيُدفع «عند التسليم»
          if (roll.chance(0.8))
            await w.owner.query(
              "update merchant_dues set is_proven = true where shipment_id = $1 and kind = 'delivery'",
              [parcel.id],
            );
          return [...dropFee(parcel), [pocketOf(parcel.holder), parcel.cash]];
        },
      };
    };
    const fail: Step = async () => {
      const parcel = await someParcel(`${withCourier} and s.direction = 'forward'`, [courierIds]);
      if (!parcel) return null;
      const by = courierOf(parcel.holder);
      if (roll.chance(0.3))
        return {
          ...operation(by, parcel, "postpone", { postponedTo: inDays(1) }),
          moves: () => dropFee(parcel),
        };
      const feePaid = roll.chance(0.6);
      return {
        ...operation(by, parcel, "fail_attempt", { reason: "refused", feePaid }),
        moves: () => {
          const undone = dropFee(parcel);
          if (!feePaid) return undone;
          doorFees.set(parcel.id, { courier: parcel.holder, fee: parcel.fee });
          return [...undone, [pocketOf(parcel.holder), parcel.fee]];
        },
      };
    };
    /** اتفق التاجر على مبلغ آخر: قسم منها يرجع، أو بُدّلت قطعة */
    const agree: Step = async () => {
      const waiting = await one<{ id: number; shop: number }>(
        `select a.id, s.merchant_id as shop from amount_requests a join shipments s on s.id = a.shipment_id
         where a.status = 'waiting' limit 1`,
      );
      if (waiting) {
        const shop = shops.find(({ id }) => id === waiting.shop);
        await shop?.owner.call("POST", `amounts/${waiting.id}/answer`, {
          answer: roll.pick(["approve", "approve", "reject"]),
        });
        return null;
      }
      const parcel = await someParcel(
        `${withCourier} and s.direction = 'forward' and s.cod_amount > 0`,
        [courierIds],
      );
      if (!parcel) return null;
      return {
        by: courierOf(parcel.holder),
        path: `shipments/${parcel.number}/amounts`,
        body: {
          ...{ requestId: randomUUID(), amount: roll.money(parcel.cash), note: null },
          back: { kind: roll.pick(["partial", "swap"]), pieces: 1, what: "قميص أزرق" },
        },
      };
    };
    const undo: Step = async () => {
      const parcel = await someParcel("s.status in ('delivered', 'partially_delivered')");
      if (!parcel) return null;
      const last = await one<{ id: string }>("select coalesce(max(id), 0) as id from cases");
      return {
        ...operation(
          roll.pick([...managers, region, ...admins, supervisor]),
          parcel,
          roll.pick(["correct_delivery", "correct_delivery", "cancel_delivery"]),
          { note: NOTE },
        ),
        // إذا كان نقدها قد عُدّ يبقى مكانه أمانة، وتُفتح له قضية. وإلا لم يقبضه المندوب أصلاً
        moves: async () => {
          const deposit = await one(
            "select id from cases where id > $1 and shipment_id = $2 and kind = 'cash_surplus'",
            [last?.id, parcel.id],
          );
          const due = await one<{ courier: string | null }>(
            `select courier_id as courier from merchant_dues where shipment_id = $1 and kind = 'delivery'
             order by id desc limit 1`,
            [parcel.id],
          );
          return deposit || !due?.courier ? [] : [[pocketOf(due.courier), -parcel.cash]];
        },
      };
    };
    const takeBack: Step = async () => {
      const parcel = await someParcel("s.status = 'delivered' and s.pieces > 1");
      if (!parcel) return null;
      const by = roll.pick([...managers, region]);
      const url = `shipments/${parcel.number}/take-back`;
      const offered = await w.call(by.cookie, "GET", `/api/${url}`);
      if (offered.statusCode !== 200) return null;
      const offer = offered.json<TakeBackOffer>();
      const refund = roll.money(parcel.cash);
      return {
        ...{ by, path: url },
        body: {
          ...{ requestId: randomUUID(), pieces: 1, what: "فستان أحمر", refund },
          ...{ by: offer.by, note: NOTE },
        },
        moves: async () => {
          if (offer.by !== "courier") return [];
          const due = await one<{ courier: string }>(
            `select courier_id as courier from merchant_dues where shipment_id = $1 and kind = 'delivery'
             order by id desc limit 1`,
            [parcel.id],
          );
          return [[pocketOf(due?.courier ?? null), -refund]];
        },
      };
    };
    /** يعيد إلى المخزن ما لم يُسلَّم، ثم يُقفل يومه */
    const closeDay: Step = async () => {
      await endDay(roll.pick(couriers));
      return null;
    };
    const endDay = async (courier: Employee) => {
      const his = await parcels(withCourier, [[courier.id]]);
      const session = await w.call(w.cookies.store, "POST", "/api/scan-sessions", {
        ...{ kind: "back", branchId: w.basra.id, courierId: courier.id },
      });
      if (session.statusCode < 300) {
        const { id } = session.json<{ id: number }>();
        for (const { number } of his)
          await w.call(w.cookies.store, "POST", `/api/scan-sessions/${id}/scans`, {
            ...{ requestId: randomUUID(), code: number },
          });
      }
      await w.closeDay(courier);
    };
    const returned: Step = async () => {
      const parcel = await someParcel("s.status = 'at_warehouse' and s.direction = 'return'");
      if (!parcel) return null;
      await w.owner.query("update shipments set current_branch_id = $1 where id = $2", [
        w.najaf.id,
        parcel.id,
      ]);
      const shop = shops.find(({ id }) => id === parcel.shop);
      const opened = await w.call(najafStore.cookie, "POST", "/api/handovers", {
        ...{ merchantId: parcel.shop, storeId: shop?.storeId ?? null },
      });
      if (opened.statusCode >= 300) return null;
      const { id } = opened.json<{ id: number }>();
      await w.call(najafStore.cookie, "POST", `/api/handovers/${id}/items`, {
        code: parcel.number,
      });
      await w.call(najafStore.cookie, "POST", `/api/handovers/${id}/send`);
      await shop?.owner.call("POST", `handovers/${id}/answer`, {
        ...{ agrees: true, count: 1, flaws: [] },
      });
      return null;
    };
    const lose: Step = async () => {
      const parcel = await someParcel(
        "s.status in ('at_warehouse', 'out_for_delivery') and s.current_branch_id = $1",
        [w.basra.id],
      );
      return (
        parcel &&
        operation(roll.pick([...managers, region]), parcel, "declare_lost", { note: NOTE })
      );
    };

    // ---------- نقد المندوب ----------
    /** إقفال انتهى الآن: ما عُدّ دخل صندوق من عدّه، ولم يبقَ على المندوب شيء */
    const closings = async (): Promise<Moves> => {
      const ended = await all<{ id: number; courier: string; cashier: string; counted: number }>(
        `select id, courier_id as courier, cashier_id as cashier, counted::int as counted
         from cash_closings where closed_at is not null and id <> all($1)`,
        [[...closed]],
      );
      return ended.flatMap(({ id, courier, cashier, counted }): Moves => {
        closed.add(id);
        const taken = counting.get(id) ?? 0;
        return [
          [boxOf(w.basra.id, cashier), counted],
          [pocketOf(courier), -taken],
        ];
      });
    };
    /** أول عدّ: ما معه الآن هو ما يُعدّ. وما يسلّمه بعده يبقى معه للعدّ القادم */
    const counted = async (): Promise<Moves> => {
      const begun = await all<{ id: number; courier: string }>(
        "select id, courier_id as courier from cash_closings where id <> all($1)",
        [[...counting.keys()]],
      );
      for (const { id, courier } of begun) {
        counting.set(id, cash.get(pocketOf(courier)) ?? 0);
        for (const [parcel, paid] of doorFees)
          if (paid.courier === courier) doorFees.delete(parcel);
      }
      return closings();
    };
    const inPocket = async (courier: Employee) => {
      const kept = await one<{ amount: number }>(
        "select -balance::int as amount from accounts where kind = 'courier_commission' and user_id = $1",
        [courier.id],
      );
      const held = cash.get(pocketOf(courier.id)) ?? 0;
      return held - Math.max(0, Math.min(held, kept?.amount ?? 0));
    };
    const countCourier: Step = async () => {
      const courier = roll.pick(couriers);
      const open = await one<{ id: number; cashier: string }>(
        `select id, cashier_id as cashier from cash_closings where courier_id = $1 and closed_at is null`,
        [courier.id],
      );
      if (!open && !cash.get(pocketOf(courier.id)) && roll.chance(0.9)) return null;
      if (!open && roll.chance(0.7)) await endDay(courier);
      const notes = notesOf(roll.count(await inPocket(courier)));
      if (!open)
        return {
          ...{
            by: roll.pick(cashiers),
            path: `couriers/${courier.id}/cash-counts`,
            body: { notes },
          },
          moves: counted,
        };
      const path = `cash-closings/${open.id}`;
      const cashier = cashiers.find(({ id }) => id === open.cashier) ?? roll.pick(cashiers);
      return roll.pick<Try>([
        { by: cashier, path: `${path}/counts`, body: { notes }, moves: closings },
        {
          ...{ by: courier, path: `${path}/answer`, moves: closings },
          body: { answer: roll.pick(["agreed", "agreed", "recount"]) },
        },
        {
          ...{ by: roll.pick([...managers, supervisor]), path: `${path}/witness` },
          ...{ body: { note: NOTE }, moves: closings },
        },
      ]);
    };

    // ---------- الصناديق والمصروف والتوريد ----------
    const spend: Step = async () => {
      const open = await all<{ id: number; amount: number }>(
        "select id, amount::int as amount from expenses where status in ('requested', 'approved') order by id",
      );
      if (open.length === 0 || roll.chance(0.3)) {
        const by = roll.pick([...cashiers, ...managers, ...treasurers]);
        return {
          ...{ by, path: "expenses" },
          body: {
            ...{ branchId: by.branchId, category: "fuel", amount: STEP + roll.money(80_000) },
            ...{ description: "وقود سيارة الفرع", receipt: null },
          },
        };
      }
      const { id, amount } = roll.pick(open);
      const by = roll.pick(moneyPeople);
      const name = roll.pick([
        "approve",
        "approve",
        "approve",
        "pay",
        "pay",
        "pay",
        "reject",
        "cancel",
      ]);
      return {
        ...{ by, path: `expenses/${id}/${name}`, body: { note: NOTE } },
        moves: () => (name === "pay" ? [[boxOf(by.branchId, by.id), -amount]] : []),
      };
    };
    const newPayout: Step = async () => {
      const ready = await all<{ id: number }>(
        `select coalesce(m.payee_id, m.id) as id from merchant_dues d join merchants m on m.id = d.merchant_id
         where d.paid_at is null and d.void_at is null and d.payout_id is null
           and d.held_by_case_id is null and (d.cash_at is not null or d.merchant_id = ${early.id})
         group by 1 having sum(d.amount) > 0 order by 1`,
      );
      const merchantId = roll.pick(ready.length > 0 ? ready : shops).id;
      return {
        ...{ by: roll.pick(cashiers), path: "payouts" },
        body: {
          merchantId,
          amount: roll.chance(0.7) ? null : roll.money(150_000) + STEP,
          method: roll.pick(["at_branch", "sent"]),
        },
      };
    };
    const stepPayout: Step = async () => {
      const open = await one<{
        id: number;
        amount: number;
        carrier: string | null;
        status: string;
      }>(
        `select id, amount::int as amount, carrier_id as carrier, status from payouts
         where status in ('requested', 'reviewed', 'approved', 'out') order by md5(id::text || $1::text) limit 1`,
        [roll.below(1_000_000)],
      );
      if (!open) return newPayout();
      const found = await openBy<PayoutDetail>(
        moneyPeople,
        `payouts/${open.id}`,
        ({ actions }) => actions.filter((name) => name !== "cancel" && name !== "reject").length,
      );
      if (!found) return null;
      const { by, file } = found;
      const { actions } = file;
      const isForbidden = actions.length === 0 || roll.chance(0.08);
      const all = [
        "review",
        "approve",
        "reject",
        "hand_over",
        "send",
        "confirm",
        "bring_back",
        "cancel",
      ];
      const others = all.filter((name) => !(actions as string[]).includes(name));
      // الإلغاء والرفض أقل من غيرهما، فلا تنتهي كل دفعة قبل أن تخرج
      const usual = actions.filter((name) => name !== "cancel" && name !== "reject");
      const name = isForbidden
        ? roll.pick(others)
        : roll.pick(usual.length > 0 && roll.chance(0.85) ? usual : actions);
      const carrier = roll.pick(couriers);
      const bodies: Record<string, object> = {
        reject: { refusal: "wrong_lines", note: NOTE },
        hand_over: { receiverName: "علي حسن" },
        confirm: { receiverName: "علي حسن" },
        send: { carrierId: carrier.id },
        bring_back: { note: NOTE },
        cancel: { note: NOTE },
      };
      const box = boxOf(w.basra.id, by.id);
      const { amount } = open;
      const moves: Record<string, Moves> = {
        hand_over: [[box, -amount]],
        send: [
          [box, -amount],
          [roadOf(carrier.id), amount],
        ],
        confirm: [[roadOf(open.carrier), -amount]],
        bring_back: [
          [box, amount],
          [roadOf(open.carrier), -amount],
        ],
      };
      return {
        ...{ by, isForbidden, path: `payouts/${open.id}/${name.replace("_", "-")}` },
        ...{ body: bodies[name] ?? {}, moves: () => moves[name] ?? [] },
      };
    };
    const newTransfer: Step = async () => {
      if (roll.chance(0.3)) {
        const [by, to] = [roll.pick([...cashiers, ...managers]), roll.pick(cashiers)];
        return {
          ...{ by, path: "cash-handovers" },
          body: { receiverId: to.id, notes: notesOf(roll.count(await fromBox(by))) },
        };
      }
      const by = roll.pick([...admins, ...treasurers, ...managers]);
      return {
        ...{ by, path: "cash-transfers" },
        body: roll.chance(0.6)
          ? { kind: "remit", branchId: w.basra.id }
          : { kind: "fund", branchId: w.basra.id, amount: STEP + roll.money(200_000) },
      };
    };
    const stepTransfer: Step = async () => {
      const open = await one<TransferRow>(
        `select id, kind, status, sender_id as sender, receiver_id as receiver, required::int as required,
           sent::int as sent, (sums->>'own')::int as own,
           (select total::int from cash_counts c where c.transfer_id = t.id order by c.id desc limit 1) as counted
         from cash_transfers t where status in ('approved', 'counted', 'sent')
         order by md5(id::text || $1::text) limit 1`,
        [roll.below(1_000_000)],
      );
      if (!open) return newTransfer();
      const witnesses = await all<{ id: string }>(
        "select user_id as id from cash_transfer_witnesses where transfer_id = $1 and confirmed_at is null",
        [open.id],
      );
      const near = everyone.filter(({ id }) => witnesses.some((one) => one.id === id));
      const found = await openBy<TransferDetail>(
        near.length > 0 ? near : moneyPeople,
        `cash-transfers/${open.id}`,
        ({ actions }) => actions.filter((name) => name !== "cancel").length,
      );
      if (!found) return null;
      const { by, file } = found;
      const { actions, carriers, candidates } = file;
      const isForbidden = actions.length === 0 || roll.chance(0.08);
      const all_ = ["count", "pack", "witness", "send", "receive", "accept", "cancel"];
      const others = all_.filter((name) => !(actions as string[]).includes(name));
      const usual = actions.filter((name) => name !== "cancel");
      const name = isForbidden
        ? roll.pick(others)
        : roll.pick(usual.length > 0 && roll.chance(0.9) ? usual : actions);
      const required = open.kind === "fund" ? (open.required ?? 0) : await fromBox(by);
      const people = candidates.length > 1 ? candidates : [...cashiers, ...managers];
      const first = roll.below(people.length);
      const bodies: Record<string, object> = {
        count: { notes: notesOf(roll.count(required)) },
        pack: {
          ...{
            seal: `S-${open.id}-${roll.below(9)}`,
            carrierId: carriers[0]?.id ?? couriers[0]?.id,
          },
          witnessIds: [people[first]?.id, people[(first + 1) % people.length]?.id],
        },
        receive: { notes: notesOf(roll.count(open.sent ?? 0)) },
        accept: { note: NOTE },
        cancel: { note: NOTE },
      };
      const place = { remit: null, fund: w.basra.id, handover: w.basra.id }[open.kind];
      return {
        ...{
          by,
          isForbidden,
          path: `cash-transfers/${open.id}/${name === "pack" ? "parcel" : name}`,
        },
        body: bodies[name] ?? {},
        moves: async () => {
          const { counted, required: due, own } = open;
          if (name === "send" && counted !== null && due !== null && own !== null) {
            // عدّ أقل من المطلوب: الباقي ليس في صندوقه. وعدّ أكثر مما فيه: كان فيه أكثر
            const left = counted < due ? own - due : Math.max(0, own - counted);
            return [
              [boxOf(open.kind === "fund" ? null : w.basra.id, by.id), left - own],
              [roadOf(by.id), counted],
            ];
          }
          if (name !== "receive" && name !== "accept") return [];
          const now = await one<{ status: string; received: number; receiver: string }>(
            "select status, received::int as received, receiver_id as receiver from cash_transfers where id = $1",
            [open.id],
          );
          if (now?.status !== "received") return [];
          return [
            [boxOf(place, now.receiver), now.received],
            [roadOf(open.sender), -(open.sent ?? 0)],
          ];
        },
      };
    };
    const checkBox: Step = async () => {
      const open = await one<CheckRow>(
        `select id, owner_id as owner, branch_id as branch, expected::int as expected, counted::int as counted
         from box_checks where closed_at is null order by md5(id::text || $1::text) limit 1`,
        [roll.below(1_000_000)],
      );
      if (open && roll.chance(0.6)) {
        const by =
          everyone.find(({ id }) => id === open.owner && roll.chance(0.6)) ??
          roll.pick([...managers, ...cashiers]);
        const box = boxOf(open.branch, open.owner);
        const fixed: Moves = [[box, open.counted - open.expected]];
        if (roll.chance(0.6))
          return {
            ...{ by, path: `box-checks/${open.id}/accept`, body: { note: NOTE } },
            moves: () => fixed,
          };
        const takesCash = roll.chance(0.5);
        return {
          ...{ by, path: `box-checks/${open.id}/witness`, body: { takesCash, note: NOTE } },
          moves: () =>
            takesCash
              ? [...fixed, [box, -open.counted], [boxOf(open.branch, by.id), open.counted]]
              : fixed,
        };
      }
      if (roll.chance(0.3)) {
        const done = await one<CheckRow>(
          `select id, owner_id as owner, branch_id as branch, expected::int as expected, counted::int as counted
           from box_checks where closed_at is not null order by id desc limit 1`,
        );
        if (!done) return null;
        const by = roll.pick([...managers, ...cashiers, region, ...admins]);
        return {
          ...{ by, path: `box-checks/${done.id}/undo`, body: { note: NOTE } },
          moves: () => [[boxOf(done.branch, done.owner), done.expected - done.counted]],
        };
      }
      if (roll.chance(0.3)) {
        const [by, away] = [roll.pick(managers), roll.pick(cashiers)];
        return {
          ...{ by, path: "absent-boxes" },
          body: {
            ...{ ownerId: away.id, branchId: w.basra.id },
            notes: notesOf(roll.count(await fromBox(away))),
          },
        };
      }
      const by = roll.pick([...cashiers, ...managers, ...treasurers]);
      return {
        ...{ by, path: "box-checks" },
        body: { notes: notesOf(roll.count(await fromBox(by))) },
      };
    };

    // ---------- القضايا وما يتبعها ----------
    const openCase: Step = async () => {
      const found = await one<{ id: number; value: number }>(
        `select id, value::int as value from cases
         where (closed_at is null or kind = 'cash_shortage') and kind <> 'courier_absent'
         order by md5(id::text || $1::text) limit 1`,
        [roll.below(1_000_000)],
      );
      if (!found) return null;
      const opened = await openBy<CaseDetail>(everyone, `cases/${found.id}`, (one) => {
        const claims = one.compensations.reduce((sum, { steps }) => sum + steps.length, 0);
        return one.decisions.length + claims + (one.chargeable ? 1 : 0) + (one.lateCash ? 1 : 0);
      });
      if (!opened) return null;
      const { by, file } = opened;
      const box = holdsBox(by) ? boxOf(by.branchId, by.id) : "box of a region";
      const url = `cases/${found.id}`;
      const tries: Try[] = [];
      if (file.decisions.length > 0) {
        const decision = roll.pick(file.decisions);
        const partial = decision === "never_collected" || decision === "covers_debt";
        const { value } = found;
        tries.push({
          ...{ by, path: `${url}/decision` },
          body: {
            ...{ decision, note: NOTE, paper: "ق-1" },
            ...(partial && roll.chance(0.5) && { amount: Math.max(STEP, roll.money(value)) }),
          },
          moves: () => {
            if (decision === "cash_found") return [[box, value]];
            return decision === "cash_returned" ? [[box, -value]] : [];
          },
        });
      }
      if (file.chargeable) {
        const userId = file.chargeable.userId ?? roll.pick(couriers).id;
        tries.push({
          ...{ by, path: `${url}/charges` },
          body: { userId, ground: "gross_negligence", reason: "ترك الحقيبة مفتوحة" },
        });
      }
      if (file.lateCash) {
        const amount = Math.max(STEP, roll.money(file.lateCash));
        tries.push({
          ...{ by, path: `${url}/late-cash` },
          body: { amount, remaining: file.lateCash, note: NOTE },
          moves: () => [[box, amount]],
        });
      }
      if (file.canPropose)
        tries.push({
          ...{ by, path: `${url}/compensations` },
          body: {
            ...{ reason: roll.pick(["lost", "partial", "fee"]), basis: "agreed", isMass: false },
            ...{ amount: STEP + roll.money(60_000), note: NOTE },
          },
        });
      for (const { id, steps } of file.compensations)
        if (steps.length > 0) {
          const step = usually(steps, ["reject"]);
          tries.push({
            ...{ by, path: `compensations/${id}/steps` },
            body: {
              step,
              note: NOTE,
              ...(step === "revise" && { amount: STEP + roll.money(60_000) }),
            },
          });
        }
      return tries.length > 0 ? roll.pick(tries) : null;
    };
    const stepCharge: Step = async () => {
      const open = await one<{ id: number; user: string }>(
        `select id, user_id as "user" from charges where stage not in ('settled', 'dropped')
         order by md5(id::text || $1::text) limit 1`,
        [roll.below(1_000_000)],
      );
      if (!open) return null;
      const found = await openBy<ChargeDetail>(
        everyone,
        `charges/${open.id}`,
        (one) => one.steps.length,
      );
      if (!found) return null;
      const { by, file } = found;
      const { steps, value, remaining } = file;
      if (steps.length === 0) return null;
      const step = usually(steps, ["drop"]);
      const plan = { amount: roll.count(value), monthlyWage: 500_000, instalment: 100_000 };
      const amount = Math.max(STEP, roll.money(Math.abs(remaining)));
      const box = boxOf(by.branchId, by.id);
      return {
        ...{ by, path: `charges/${open.id}/steps` },
        body: {
          ...{ step, note: NOTE, paper: "ق-2" },
          ...(["decide", "review", "rule"].includes(step) && plan),
          ...(["pay", "deduct"].includes(step) && { amount, remaining }),
        },
        moves: () => {
          if (step === "pay") return [[box, amount]];
          return step === "refund" ? [[box, remaining]] : [];
        },
      };
    };
    const advance: Step = async () => {
      const open = await one<{ id: number }>(
        "select id from advances where status in ('requested', 'approved', 'open') limit 1",
      );
      if (!open)
        return {
          ...{
            by: roll.pick([...managers, ...cashiers]),
            path: `merchants/${borrower.id}/advance`,
          },
          body: { amount: 10_000 + roll.money(90_000), note: NOTE },
        };
      const found = await openBy<AdvanceDetail>(
        moneyPeople,
        `advances/${open.id}`,
        ({ actions }) => actions.filter((name) => name !== "reject").length,
      );
      if (!found) return null;
      const { by, file } = found;
      if (file.actions.length === 0) return null;
      const step = usually(file.actions, ["reject", "write_off"]);
      const { remaining } = file;
      const amount = step.startsWith("repay")
        ? Math.max(STEP, roll.money(remaining))
        : step === "approve"
          ? 1000 + roll.money(9000)
          : (file.payable ?? file.amount);
      const box = boxOf(w.basra.id, by.id);
      return {
        ...{ by, path: `advances/${open.id}/steps` },
        body: {
          ...{ step, amount, remaining, note: NOTE, paper: "س-1", receiverName: "علي حسن" },
        },
        moves: () => {
          if (step === "pay") return [[box, -amount]];
          return step === "repay" ? [[box, amount]] : [];
        },
      };
    };

    // ---------- شركة التوصيل ----------
    const toCarrier: Step = async () => {
      const parcel = await someParcel(
        `s.status = 'at_warehouse' and s.direction = 'forward' and s.current_branch_id = $1
           and s.cod_amount > 0`,
        [w.basra.id],
      );
      if (parcel) await giveTo(w, carrierId, parcel.number).catch(() => null);
      return null;
    };
    const carrierNews: Step = async () => {
      const parcel = await someParcel(
        "s.status = 'out_for_delivery' and s.holder_type = 'carrier' and s.direction = 'forward'",
      );
      if (!parcel) return toCarrier();
      const isDelivered = roll.chance(0.75);
      return {
        ...{ by: support, path: `carriers/${carrierId}/results` },
        body: {
          ...{ requestId: randomUUID(), number: parcel.number, postponedTo: null, note: NOTE },
          ...(isDelivered
            ? { meaning: "delivered", amount: roll.count(parcel.cash), reason: null }
            : { meaning: "failed", amount: null, reason: "refused" }),
        },
      };
    };
    const settleCarrier: Step = async () => {
      const disputed = await one<{ id: number }>(
        "select id from carrier_lines where is_disputed and settlement_id is null limit 1",
      );
      const by = roll.pick([...admins, ...treasurers, ...treasurers, ...treasurers]);
      if (disputed && roll.chance(0.7))
        return {
          ...{ by, path: `carrier-lines/${disputed.id}/decide` },
          body: { verdict: roll.pick(["ours", "theirs"]), note: NOTE },
        };
      const seen = await w.call(by.cookie, "GET", `/api/carriers/${carrierId}`);
      if (seen.statusCode !== 200) return null;
      const { money } = seen.json<{ money: { theyOwe: number; weOwe: number } | null }>();
      if (!money) return null;
      const net = money.theyOwe - money.weOwe;
      if (net === 0 && roll.chance(0.9)) return carrierNews();
      return {
        ...{ by, path: `carriers/${carrierId}/settle` },
        body: { net, way: net > 0 ? "cash" : null, reference: null },
        moves: () => (net > 0 ? [[boxOf(by.branchId, by.id), net]] : []),
      };
    };
    const closeBranch: Step = async () => ({
      ...{ by: roll.pick(managers), path: "branch-days" },
      body: { branchId: w.basra.id, note: null },
    });
    /** كما ينتهي يوم الفرع: كل مندوب يُعدّ نقده، ثم كل صندوق، ثم يُقفل. ومن بقي عنده شيء يوقفه */
    async function finishDay(): Promise<void> {
      for (const courier of couriers) {
        await endDay(courier);
        const by = roll.pick(cashiers);
        await take(async () => ({
          ...{ by, path: `couriers/${courier.id}/cash-counts`, moves: counted },
          body: { notes: notesOf(await inPocket(courier)) },
        }));
      }
      for (const by of [...cashiers, ...managers]) {
        const amount = cash.get(boxOf(by.branchId, by.id));
        if (amount !== undefined)
          await take(async () => ({ by, path: "box-checks", body: { notes: notesOf(amount) } }));
      }
      await take(closeBranch);
    }

    /** ما يعمله النظام وحده كل دقيقة أو ساعة */
    const clock: Step = async () => {
      await w.app.background.runNow(
        roll.pick(["advances", "advance_days", "charge_deadlines", "case_deadlines", "case_days"]),
      );
      return null;
    };

    const STEPS: [weight: number, step: Step][] = [
      [9, newParcels],
      [9, goOut],
      [36, deliver],
      [6, fail],
      [5, agree],
      [8, undo],
      [4, takeBack],
      [6, closeDay],
      [14, countCourier],
      [3, returned],
      [2, lose],
      [6, spend],
      [6, newPayout],
      [18, stepPayout],
      [3, newTransfer],
      [16, stepTransfer],
      [8, checkBox],
      [14, openCase],
      [8, stepCharge],
      [6, advance],
      [3, toCarrier],
      [5, carrierNews],
      [3, settleCarrier],
      [1, closeBranch],
      [4, clock],
    ];
    const weights = STEPS.reduce((sum, [weight]) => sum + weight, 0);
    const anyStep = (): Step => {
      let left = roll.below(weights);
      for (const [weight, step] of STEPS) {
        left -= weight;
        if (left < 0) return step;
      }
      return deliver;
    };

    // ---------- الإرسال والمقارنة ----------
    const send = ({ by, path, body }: Request) =>
      w.call(by.cookie, "POST" satisfies InjectOptions["method"], `/api/${path}`, body);
    const tell = (attempt: Request, answers: Answer[]) => {
      const codes = answers.map((one) =>
        one.statusCode < 400 ? "ok" : `${one.statusCode} ${one.json().code}`,
      );
      story.push(`${attempt.by.name} ${attempt.path} ${JSON.stringify(attempt.body)} → ${codes}`);
      if (story.length > 40) story.shift();
    };
    const sealed = async () => JSON.stringify(await one(seal));

    async function take(step: Step): Promise<void> {
      const attempt = await step();
      if (!attempt) return;
      const isTwice = !attempt.isForbidden && roll.chance(0.12);
      const before = await sealed();
      const answers = isTwice
        ? await Promise.all([send(attempt), send(attempt)])
        : [await send(attempt)];
      tell(attempt, answers);
      const broken = answers.find(({ statusCode }) => statusCode >= 500);
      if (broken) throw new Error(`${attempt.path}: ${broken.body}`);
      const accepted = answers.find(({ statusCode }) => statusCode < 400);
      counts[accepted ? "accepted" : "refused"] += 1;
      if (!accepted) {
        // ما يُخصم للسلفة من الشحنات يُحفظ قبل خطوتها عمداً، ولو رُفضت الخطوة
        if (!attempt.path.startsWith("advances/") && (await sealed()) !== before)
          throw new Error(`${attempt.path} was refused and still changed something`);
        return;
      }
      if (attempt.isForbidden) throw new Error(`${attempt.path} should have been refused`);
      for (const [place, change] of (await attempt.moves?.(accepted)) ?? []) move(place, change);
    }

    /** ما في الدفتر من نقد هو ما في الأيدي، في كل مكان وحده */
    async function compareCash(): Promise<string[]> {
      const rows = await all<{ place: string; amount: number }>(
        `select case kind when 'cash_box' then 'box ' || coalesce(branch_id, 0) when 'courier_cash' then 'pocket'
           else 'road' end || ' ' || user_id as place, sum(balance)::int as amount
         from accounts where kind in ('cash_box', 'courier_cash', 'cash_in_transit') group by 1`,
      );
      const ledger = new Map(rows.map(({ place, amount }) => [place, amount]));
      const places = new Set([...ledger.keys(), ...cash.keys()]);
      const wrong = [...places].flatMap((place) => {
        const [here, there] = [cash.get(place) ?? 0, ledger.get(place) ?? 0];
        if (here < 0) return [`${place}: ${here} is less than nothing`];
        return here === there ? [] : [`${place}: ${here} in hand, ${there} in the ledger`];
      });
      return wrong;
    }
    /** الفحوص الليلية كلها من أول الدفتر، ومعها ما لا تفحصه */
    async function compareLedger(): Promise<string[]> {
      const checks = checksSince(new Date(0));
      const wrong: string[] = [];
      await w.db.asSystem(async (tx) => {
        for (const code of LEDGER_CHECK_CODES) {
          const { rows } = await tx.execute(checks[code]);
          if (rows.length > 0) wrong.push(`${code}: ${JSON.stringify(rows.slice(0, 3))}`);
        }
      });
      // كل شحنة سُلّمت: لتاجرها مبلغها بلا أجرتنا، مرة واحدة. وغيرها لا شيء له عنها
      const dues = await all(
        `select s.number, s.status, coalesce(d.amount, 0)::int as actual,
           case when s.status in ('delivered', 'partially_delivered') then s.cod_amount - s.fee else 0 end::int as expected
         from shipments s left join (
           select shipment_id, sum(amount) as amount from merchant_dues
           where kind in ('delivery', 'delivery_undone', 'delivery_cancelled') and (void_at is null or paid_at is not null)
           group by shipment_id
         ) d on d.shipment_id = s.id
         where s.id in (select shipment_id from merchant_dues)
           and coalesce(d.amount, 0) <> case when s.status in ('delivered', 'partially_delivered') then s.cod_amount - s.fee else 0 end`,
      );
      if (dues.length > 0) wrong.push(`dues: ${JSON.stringify(dues.slice(0, 3))}`);
      const below = await all(
        `select kind, user_id, merchant_id, balance::int from accounts where
           (kind in ('cash_box', 'courier_cash', 'cash_in_transit', 'merchant_advance') and balance < 0)
           or (kind = 'customer_deposit' and balance > 0)`,
      );
      if (below.length > 0) wrong.push(`below zero: ${JSON.stringify(below.slice(0, 3))}`);
      // كل يوم مقفل يبدأ مما انتهى إليه سابقه، وآخره ما في صناديق الفرع عند آخر قيد فيه
      const days = await all(
        `select day, sums
         from (select *, lag((sums->>'closing')::bigint, 1, 0::bigint) over (partition by branch_id order by id) as before
           from branch_closings) c
         where (sums->>'opening')::bigint <> before or (sums->>'closing')::bigint <> (
           select sum(value::bigint) from jsonb_each_text(sums) where key <> 'closing')
           or (sums->>'closing')::bigint <> (select coalesce(sum(l.amount), 0) from ledger_lines l
             join accounts a on a.id = l.account_id
             where a.kind = 'cash_box' and a.branch_id = c.branch_id and l.entry_id <= c.last_entry_id)`,
      );
      if (days.length > 0) wrong.push(`branch days: ${JSON.stringify(days.slice(0, 3))}`);
      return wrong;
    }

    return {
      story,
      counts,
      async walk(steps: number): Promise<void> {
        for (let i = 0; i < steps; i += 1) {
          await take(anyStep());
          const wrong = await compareCash();
          if (wrong.length > 0) throw new Error(wrong.join("\n"));
        }
        const wrong = await compareLedger();
        if (wrong.length > 0) throw new Error(wrong.join("\n"));
      },
      /** يوم جديد: من أُقفل نقده يخرج مرة ثانية */
      nextDay: async () => {
        if (roll.chance(0.6)) await finishDay();
        await w.passDays(1);
        // اليوم المقفل لا يُعدّل، فيُرفع قيده ليصير يوم أمس
        await w.owner.query(`alter table branch_closings disable trigger branch_closings_no_change;
          update branch_closings set day = day - 10000;
          update branch_closings set day = day + 9999, closed_at = closed_at - interval '1 day';
          alter table branch_closings enable trigger branch_closings_no_change`);
      },
    };
  }
  return { start, close: () => w.close() };
}

/** ما لا يغيّره طلب مرفوض */
const WATCHED = [
  ...["accounts", "merchant_dues", "payouts", "cash_transfers", "cash_closings", "cash_counts"],
  ...["box_checks", "cases", "charges", "compensations", "expenses", "advances", "carrier_lines"],
];
interface Parcel {
  number: string;
  id: number;
  status: string;
  direction: string;
  cash: number;
  fee: number;
  holder: string | null;
  shop: number;
  pieces: number;
}
interface TransferRow {
  id: number;
  kind: "remit" | "fund" | "handover";
  status: string;
  sender: string | null;
  receiver: string | null;
  required: number | null;
  sent: number | null;
  own: number | null;
  counted: number | null;
}
interface CheckRow {
  id: number;
  owner: string;
  branch: number | null;
  expected: number;
  counted: number;
}
