/** ما يحدث في ثانية من ساعة الذروة، وما نتوقعه من كل طلب */
import { randomInt, randomUUID } from "node:crypto";
import { OPEN, PAGE } from "../harness.ts";
import { order } from "../link.ts";
import { asStaff, type Branch, type Parcel, type People } from "./people.ts";
import type { Ask, Servers } from "./servers.ts";

/** ما قال السيرفر إنه حُفظ. نبحث عنه في القاعدة بعد الضغط */
export interface Saved {
  orders: string[];
  scans: string[];
  delivered: Parcel[];
}
export interface Job {
  name: string;
  perSecond: number;
  target: number;
  /** يرجع سبب الخطأ، أو null */
  run: () => Promise<string | null>;
}

/** 150,000 شحنة في اليوم، سُبعها في ساعة الذروة */
const SHIPMENTS = 6;
const SCANS = 25;
const WRITE = 300;
const SCAN = 200;

const anyOf = <T>(items: readonly T[]): T => items[randomInt(items.length)] as T;

export async function plan(
  servers: Servers,
  { company, branches, tracked }: People,
  saved: Saved,
  load: number,
): Promise<Job[]> {
  const read = (ask: () => Ask) => async () => {
    const { status, body } = await servers.ask(ask());
    return status === 200 ? null : `${status} ${body.slice(0, 200)}`;
  };
  const screen = (path: string, cookie: string): Ask => ({
    ...{ method: "GET", path, headers: asStaff(cookie) },
  });
  /** كل فرع بدوره، حتى ينتهي ما بيد الجميع */
  const turns = (parcelsOf: (branch: Branch) => Parcel[]) => {
    let turn = 0;
    return () => {
      const branch = branches[turn++ % branches.length] as Branch;
      const parcel = parcelsOf(branch).pop();
      if (!parcel) throw new Error("the people ran out of work: gather more");
      return { branch, parcel };
    };
  };
  const nextScan = turns(({ store }) => store.parcels);
  const nextVisit = turns(({ courier }) => courier.parcels);
  const numbers = branches.flatMap(({ store }) => store.parcels.map(({ number }) => number));
  const sessions = await openSessions(servers, branches);
  const withKey = ({ secret }: Branch) => ({ authorization: `Bearer ${secret}` });

  const create = async () => {
    const payload = order();
    const headers = withKey(anyOf(branches));
    const answer = await servers.ask({ method: "POST", path: "/v1/shipments", headers, payload });
    if (answer.status !== 201 && answer.status !== 200) return `${answer.status} ${answer.body}`;
    saved.orders.push(payload.reference);
    return null;
  };
  const scan = async () => {
    const { branch, parcel } = nextScan();
    const answer = await servers.ask({
      ...{ method: "POST", path: `/api/scan-sessions/${sessions.get(branch.id)}/scans` },
      headers: asStaff(branch.store.cookie),
      payload: { requestId: randomUUID(), code: parcel.number },
    });
    if (answer.status !== 200) return `${answer.status} ${answer.body}`;
    const { scan: made } = JSON.parse(answer.body);
    if (!made.ok) return made.message;
    saved.scans.push(parcel.number);
    return null;
  };
  const deliver = async () => {
    const { branch, parcel } = nextVisit();
    const now = new Date().toISOString();
    const result = {
      ...{ requestId: randomUUID(), number: parcel.number, result: "deliver" },
      ...{ at: now, knownAt: now, collected: parcel.amount },
    };
    const answer = await servers.ask({
      ...{ method: "POST", path: "/api/courier-app/results" },
      headers: asStaff(branch.courier.cookie),
      payload: { sentAt: now, results: [result] },
    });
    if (answer.status !== 200) return `${answer.status} ${answer.body}`;
    const [{ outcome, message }] = JSON.parse(answer.body);
    if (outcome !== "saved") return message;
    saved.delivered.push(parcel);
    return null;
  };

  const jobs: Job[] = [
    { name: "نظام تاجر ينشئ شحنة", perSecond: SHIPMENTS, target: WRITE, run: create },
    { name: "مسح في المخزن", perSecond: SCANS, target: SCAN, run: scan },
    { name: "المندوب يسلّم ويقبض", perSecond: SHIPMENTS, target: WRITE, run: deliver },
    {
      ...{ name: "الزبون يفتح صفحته", perSecond: 15, target: OPEN },
      run: read(() => ({
        ...{ method: "GET", path: `/api/track/${anyOf(tracked)}`, headers: {} },
      })),
    },
    {
      ...{ name: "بحث برقم شحنة", perSecond: 7.5, target: OPEN },
      run: read(() => screen(`/api/shipments?q=${anyOf(numbers)}`, anyOf(branches).manager)),
    },
    {
      ...{ name: "آخر شحنات الفرع", perSecond: 5, target: PAGE },
      run: read(() => screen("/api/shipments", anyOf(branches).manager)),
    },
    {
      ...{ name: "نظام تاجر يقرأ ما حدث", perSecond: 5, target: WRITE },
      run: read(() => ({
        ...{ method: "GET", path: "/v1/events", headers: withKey(anyOf(branches)) },
      })),
    },
    {
      ...{ name: "الرئيسية، فرع", perSecond: 2.5, target: PAGE },
      run: read(() => {
        const { id, manager } = anyOf(branches);
        return screen(`/api/overview?branchId=${id}`, manager);
      }),
    },
    {
      ...{ name: "قائمة المندوب", perSecond: 2.5, target: OPEN },
      run: read(() => screen("/api/courier-app/day", anyOf(branches).courier.cookie)),
    },
    {
      ...{ name: "الرئيسية، كل الشركة", perSecond: 0.25, target: PAGE },
      run: read(() => screen("/api/overview", company)),
    },
  ];
  return jobs.map((job) => ({ ...job, perSecond: job.perSecond * load }));
}

/** عمل إدخال مفتوح في كل مخزن */
async function openSessions(servers: Servers, branches: Branch[]): Promise<Map<number, number>> {
  const sessions = new Map<number, number>();
  for (const { id, store } of branches) {
    const { status, body } = await servers.ask({
      ...{ method: "POST", path: "/api/scan-sessions", headers: asStaff(store.cookie) },
      payload: { kind: "receive", branchId: id },
    });
    if (status >= 400) throw new Error(body);
    sessions.set(id, JSON.parse(body).id);
  }
  return sessions;
}
