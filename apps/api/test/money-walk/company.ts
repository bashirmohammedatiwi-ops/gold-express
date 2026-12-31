/** من يعمل في هذا اليوم: موظفو فرع وإدارة، ومندوبان، وخمسة تجار أحدهم شريك، وشركة توصيل */
import { createBranchWork } from "../branch-work.ts";
import { startCarrier } from "../carrier.ts";
import { createMerchantApp } from "../merchant-app.ts";
import type { Employee, Shop } from "./parts.ts";

export type Company = Awaited<ReturnType<typeof openCompany>>;

export async function openCompany() {
  const w = await createBranchWork();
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
  const courierIds = couriers.map(({ id }) => id);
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

  const [early, borrower] = shops as [Shop, Shop, Shop];
  return {
    ...{ w, one, all, cashiers, managers, supervisor, support, region, admins, treasurers },
    ...{ couriers, courierIds, najafStore, everyone, moneyPeople, shops, early, borrower },
    carrierId,
  };
}
