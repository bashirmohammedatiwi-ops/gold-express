/** فرع وهمي انتقل من النظام القديم الليلة: ناسه وملفاته وتوقيعه، بلا شاشات. شاشاته في apps/web/e2e */
import {
  type CaseOpening,
  type Opening,
  type OpeningMove,
  type OpeningPerson,
  openingTemplate,
} from "@dahab/shared";
import { Desk } from "./office.ts";

const ADMIN = "07700000001";
const COMPANY_ACCOUNTANT = "07700000008";

/** على ورق التاجر سطران: شحنة له، وأجرة عليه */
export const OWED = 200_000;
export const CHARGED = 40_000;

export async function movedBranch(shop: { name: string; phone: string }) {
  const admin = await Desk.withCode(ADMIN);
  const { id: branchId } = await admin.post<{ id: number }>("/branches", {
    ...{ code: "HND", name: "فرع الهندية", governorate: "karbala", regionId: null },
    ...{ phone: null, address: null, isHandoverOnly: true },
  });
  let hired = 0;
  const hire = async (role: string, fullName: string, scope = "branch") => {
    const phone = `0771100009${hired++}`;
    const place = { regionId: null, branchId: scope === "branch" ? branchId : null };
    const { temporaryPassword } = await admin.post<{ temporaryPassword: string }>("/users", {
      ...{ role, fullName, phone, scope, stationId: null, ...place },
    });
    return Desk.hired(phone, temporaryPassword);
  };
  const accountant = await hire("accountant", "رنا محسن");
  const witness = await hire("operations", "حيدر سالم");
  const manager = await hire("branch_manager", "وسام جبار");
  const office = await Desk.withCode(COMPANY_ACCOUNTANT);

  const { id } = await accountant.post<Opening>("/openings", { branchId });
  const path = `/openings/${id}`;
  const upload = (kind: "merchants" | "shipments" | "dues", ...lines: string[]) =>
    accountant.sendFile(`${path}/files/${kind}`, [
      openingTemplate(kind).headers.join(","),
      ...lines,
    ]);
  await upload("merchants", `1042,${shop.name},${shop.phone},,كربلاء`);
  await manager.post(`${path}/merchants`, {});
  await upload("shipments");
  await upload(
    "dues",
    `1042,Q-1,,15/12/2026,205000,5000,${OWED},`,
    `1042,,أجور راجع,16/12/2026,0,0,-${CHARGED},7`,
  );
  // صندوقه فارغ، ويُعدّ أمام شاهد مع ذلك
  const people = await accountant.get<OpeningPerson[]>(`${path}/people`);
  const box = `${path}/counts/${people.find(({ name }) => name === "رنا محسن")?.id}`;
  await accountant.post(`${path}/count`, { counted: 0 });
  await witness.post(`${box}/witness`, { counted: 0 });
  await office.put(`${box}/booked`, { booked: 0 });
  const figures = { merchants: OWED - CHARGED, held: OWED - CHARGED, hasOwnRecords: true };
  await office.put(`${path}/figures`, figures);
  const { calls } = await office.get<Opening>(path);
  const merchantId = calls[0]?.merchantId;
  await office.put(`${path}/calls/${merchantId}`, { result: "confirmed", note: null });
  await manager.post(`${path}/sign`, { nothingOnTheWay: true });
  await admin.post(`${path}/approve`, {});
  return {
    merchantId,
    accountant,
    manager,
    decider: await hire("hq_admin", "سعاد كاظم", "company"),
  };
}

type Moved = Awaited<ReturnType<typeof movedBranch>>;

/** يطلب المحاسب نقص رصيده، ويوافق المدير ثم الإدارة، فيبقى جواب التاجر */
export async function askToReduce(
  { merchantId, accountant, manager, decider }: Moved,
  amount: number,
): Promise<void> {
  const { id } = await accountant.post<OpeningMove>("/opening-moves", {
    ...{ requestId: crypto.randomUUID(), kind: "correction", merchantId, amount: -amount },
    ...{ reason: "سطر كُتب مرتين في الملف", paper: null },
  });
  for (const desk of [manager, decider]) await desk.post(`/opening-moves/${id}/approve`, {});
}

/** تقبل الإدارة من كل سطر في اعتراضه المبلغ المكتوب، ومن لم يوافق على النقل هو من يحكم */
export async function decideObjection(decider: Desk, amount: number): Promise<void> {
  const { items } = await decider.get<{ items: { id: number; kind: string }[] }>("/cases");
  const id = items.find(({ kind }) => kind === "opening_objection")?.id;
  const { objections } = await decider.get<CaseOpening>(`/cases/${id}/opening`);
  await decider.post(`/cases/${id}/opening-decision`, {
    ...{ decision: "objection", note: "راجعنا الأوراق", document: "دفتر 12" },
    accepted: objections.map(({ id: objectionId }) => ({ objectionId, amount })),
  });
}
