/** دفتر نظيف قبل كل بذرة: أرقام الشركة، وتاجران لهما اتفاق، ونقد في ثلاثة صناديق */
import { putInBox, resetMoney } from "../money.ts";
import { boxOf } from "./parts.ts";
import type { Walk } from "./walk.ts";

export async function cleanBooks({
  w,
  cashiers,
  treasurers,
  early,
  borrower,
  move,
}: Walk): Promise<void> {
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
}
