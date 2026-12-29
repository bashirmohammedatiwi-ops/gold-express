/** شركة توصيل وهمية: ملفها عندنا جاهز للعمل، ونظامها سيرفر بشكل واجهتنا */
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { CarrierBatch, CarrierFile, CarrierLink } from "@dahab/shared";
import type { BranchWork } from "./branch-work.ts";

const PHONES = ["07811110001", "07811110002", "07811110003", "07811110004", "07811110005"];

export async function startCarrier(b: BranchWork, link: CarrierLink, over: object = {}) {
  const { admin } = b.cookies;
  await b.must(admin, "PUT", "/api/modules/carriers/switch", {
    ...{ enabled: true, branchId: null, isReady: true },
  });
  const phone = PHONES.pop();
  const { id } = await b.must<{ id: number }>(admin, "POST", "/api/carriers", {
    ...{ name: `شركة ${phone?.slice(-2)}`, phone, branchId: b.najaf.id, link },
  });
  await b.must(admin, "PUT", `/api/carriers/${id}/prices`, {
    prices: [
      { governorate: "basra", centerFee: 4000, edgeFee: 6000, returnFee: 1000, isRouted: true },
    ],
  });
  await b.must(admin, "PATCH", `/api/carriers/${id}`, { debtCeiling: 1_000_000, ...over });
  await b.must<CarrierFile>(admin, "POST", `/api/carriers/${id}/start`);
  return id;
}

/** يمسحها ويسلّمها لمندوب الشركة. تبقى بعهدتنا حتى تؤكدها */
export async function handTo(b: BranchWork, id: number, ...numbers: string[]): Promise<number> {
  const { store } = b.cookies;
  let batchId = 0;
  for (const code of numbers) {
    const scanned = await b.must<{ batchId: number }>(store, "POST", `/api/carriers/${id}/scan`, {
      ...{ branchId: b.basra.id, code },
    });
    ({ batchId } = scanned);
  }
  await b.must(store, "POST", `/api/carrier-batches/${batchId}/give`, { receiverName: "كرار" });
  return batchId;
}
/** ومعها ورقة موقعة بالعدد */
export async function giveTo(b: BranchWork, id: number, ...numbers: string[]) {
  const batchId = await handTo(b, id, ...numbers);
  return b.must<CarrierBatch>(b.cookies.store, "POST", `/api/carrier-batches/${batchId}/confirm`, {
    ...{ numbers: null, confirmedBy: "كرار" },
  });
}

interface FakeParcel {
  number: string;
  reference: string;
  status: string;
  cod_amount: number;
  is_returning: boolean;
  failure_reason: string | null;
  postponed_to: string | null;
  status_changed_at: string;
  fee: number | null;
}
export async function fakeCompany() {
  const parcels = new Map<string, FakeParcel>();
  const events: object[] = [];
  const state = { isDown: false, refuses: false, tried: 0 };
  const server = http.createServer(async (request, response) => {
    let sent = "";
    for await (const chunk of request) sent += chunk;
    const answer = (status: number, body: object) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    state.tried += 1;
    if (state.isDown) return answer(503, {});
    const url = new URL(request.url ?? "", "http://localhost");
    const [, , what, number, action] = url.pathname.split("/");
    if (what === "events") {
      const after = Number(url.searchParams.get("after")?.split(".")[1] ?? 0);
      const items = events.slice(after);
      return answer(200, { items, next: `1.${events.length}`, has_more: false });
    }
    if (request.method === "GET" && !number) {
      return answer(200, { items: [...parcels.values()], next: null });
    }
    if (request.method === "POST" && !number) {
      const message = "المنطقة غير معروفة";
      const error = { code: "unknown_area", message, message_en: "unknown", fields: [] };
      if (state.refuses) return answer(422, { error });
      const body = JSON.parse(sent) as FakeParcel;
      // المرجع نفسه شحنة واحدة، ولو أُلغيت
      const before = [...parcels.values()].find((one) => one.reference === body.reference);
      if (before) return answer(200, before);
      const parcel = {
        ...{ number: `CO-${parcels.size + 1}`, reference: body.reference, status: "new" },
        ...{ cod_amount: body.cod_amount, is_returning: false, failure_reason: null },
        ...{ postponed_to: null, status_changed_at: new Date().toISOString(), fee: 4000 },
      };
      parcels.set(parcel.number, parcel);
      return answer(201, parcel);
    }
    const parcel = parcels.get(number ?? "");
    if (!parcel) return answer(404, {});
    if (action === "cancel") parcel.status = "cancelled";
    return answer(200, parcel);
  });
  await new Promise<void>((ready) => server.listen(0, "localhost", ready));
  return {
    parcels,
    state,
    link: () => ({
      ...{ system: "dahab", secret: "test-key-of-the-company" },
      baseUrl: `http://localhost:${(server.address() as AddressInfo).port}`,
    }),
    of(reference: string): FakeParcel {
      const parcel = [...parcels.values()].findLast((one) => one.reference.startsWith(reference));
      if (!parcel) throw new Error(`the company never got ${reference}`);
      return parcel;
    },
    /** يتغير عندها، ولا نعلم حتى نقرأ أخبارها */
    change(reference: string, change: Partial<FakeParcel>, isTold = true, when = new Date()): void {
      const parcel = this.of(reference);
      const at = when.toISOString();
      Object.assign(parcel, change, { status_changed_at: at });
      if (!isTold) return;
      events.push({
        ...{ id: events.length + 1, type: "shipment.delivered", created_at: at, merchant_id: 1 },
        data: { ...parcel },
      });
    },
    /** نوع حدث أضافوه بعد أن ربطنا */
    addEvent(type: string): void {
      const at = new Date().toISOString();
      events.push({ id: events.length + 1, type, created_at: at, merchant_id: 1, data: null });
    },
    close: () => new Promise((closed) => server.close(closed)),
  };
}
