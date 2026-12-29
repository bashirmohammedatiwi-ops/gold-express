import { describe, expect, test } from "vitest";
import {
  HIRED_JOBS,
  JOBS,
  jobsToGive,
  type Membership,
  mayManage,
  memberCan,
  needsFreshCode,
  workSentences,
} from "./merchant-team.ts";

const KARRADA = 1;
const MANSOUR = 2;
const member = (job: Membership["job"], over: Partial<Membership> = {}): Membership => ({
  job,
  powers: JOBS[job].optional,
  allStores: false,
  storeIds: [KARRADA],
  onlyOwn: false,
  governorates: [],
  ...over,
});
const owner = member("owner", { allStores: true, storeIds: [] });
const manager = member("store_manager");

describe("فريق التاجر", () => {
  test("لا يرى الأجرة إلا صاحب الحساب ومدير المتجر والمحاسب", () => {
    const seeFee = (["owner", ...HIRED_JOBS] as const).filter((job) =>
      memberCan(member(job), "fee.read"),
    );
    expect(seeFee).toEqual(["owner", "store_manager", "accountant"]);
  });

  test("المال لصاحب الحساب والمحاسب وحدهما، وما يملكه صاحب الحساب لا يُعطى", () => {
    for (const job of HIRED_JOBS) {
      expect(memberCan(member(job), "money.use")).toBe(job === "accountant");
      expect(memberCan(member(job), "account.own")).toBe(false);
    }
  });

  test("مدير المتجر يعطي أربعة أعمال، وليس بينها محاسب ولا مدير", () => {
    expect(jobsToGive(manager)).toEqual(["order_entry", "packing", "customer_service", "viewer"]);
    expect(jobsToGive(member("order_entry"))).toEqual([]);
    expect(jobsToGive(owner)).toEqual(HIRED_JOBS);
  });

  test("مدير المتجر يدير من كل متاجره ضمن متاجره هو", () => {
    expect(mayManage(manager, member("packing"))).toBe(true);
    expect(mayManage(manager, member("packing", { storeIds: [KARRADA, MANSOUR] }))).toBe(false);
    expect(mayManage(owner, member("packing", { storeIds: [KARRADA, MANSOUR] }))).toBe(true);
  });

  test("ولا يمس من فُتحت له صلاحية، ولا مديراً ولا محاسباً ولا صاحب الحساب", () => {
    expect(mayManage(manager, member("packing", { powers: ["fee.read"] }))).toBe(false);
    expect(mayManage(manager, member("packing", { onlyOwn: true }))).toBe(false);
    expect(mayManage(owner, member("packing", { onlyOwn: true }))).toBe(true);
    const inBasra = { governorates: ["basra"] } as const;
    expect(mayManage(manager, member("packing", inBasra))).toBe(false);
    expect(mayManage(owner, member("packing", inBasra))).toBe(true);
    // مقيّد لا يضيف من يرى ما لا يراه هو
    expect(mayManage(member("store_manager", inBasra), member("packing"))).toBe(false);
    for (const job of ["store_manager", "accountant", "owner"] as const) {
      expect(mayManage(manager, member(job, { powers: [] }))).toBe(false);
    }
    expect(mayManage(owner, owner)).toBe(false);
  });

  test("الجملتان مما فُتح له، لا من اسم عمله", () => {
    const packing = workSentences({ job: "packing", powers: [] });
    expect(packing.canText).not.toContain("المال");
    expect(packing.cannotText).toContain("كشوفها");
    const trusted = workSentences({ job: "packing", powers: ["money.use"] });
    expect(trusted.canText).toContain("رؤية رصيد كل المتاجر وكشوفها");
    expect(trusted.cannotText).toBe("إنشاء شحنة أو تغييرها");
    expect(workSentences({ job: "store_manager", powers: [] }).cannotText).toContain("رؤية الأجرة");
  });

  test("المال وإدارة الفريق ورفع الحد برمز جديد، وغيرها بلا رمز", () => {
    const limits = { discountPerShipment: 10_000, discountPerDay: 100_000 };
    const plain = { powers: [], ...limits };
    expect(needsFreshCode(null, plain)).toBe(false);
    expect(needsFreshCode(plain, { ...plain, powers: ["fee.read"] })).toBe(false);
    expect(needsFreshCode(plain, { ...plain, powers: ["money.use"] })).toBe(true);
    expect(needsFreshCode(null, { ...plain, powers: ["team.manage"] })).toBe(true);
    expect(needsFreshCode(plain, { ...plain, discountPerShipment: 15_000 })).toBe(true);
    expect(needsFreshCode(null, { ...plain, discountPerDay: 200_000 })).toBe(true);
    const raised = { ...plain, discountPerShipment: 15_000 };
    expect(needsFreshCode(raised, raised)).toBe(false);
    expect(needsFreshCode(raised, plain)).toBe(false);
  });
});
