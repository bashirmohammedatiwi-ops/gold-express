/** فتح فرع كاملاً: بياناته وأول موظفيه ومساراته ومناطقه وأرقامه في معاملة واحدة. ما رُفض منها يلغي كلها */
import {
  type BranchOpened,
  type branchOpenBody,
  can,
  type Permission,
  type UserWithPassword,
} from "@dahab/shared";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branches } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, fromUniqueViolation } from "../../lib/errors.ts";
import { startOwnership } from "../../lib/parties.ts";
import { addArea } from "../areas/areas.service.ts";
import { addRoute } from "../branch-routes/branch-routes.service.ts";
import { askOnClash } from "../merchant-team/phone-clash.ts";
import { UsersService } from "../users/users.service.ts";
import { copyRules } from "../work-rules/work-rules.service.ts";
import { assertRegionOpen, describeBranch, regionName } from "./branches.service.ts";
import { chooseAreas, takeAreas } from "./opening-areas.ts";

type Input = z.output<typeof branchOpenBody>;

/** الشاشة تخفي ما ليس له. هذا لمن يرسل الطلب بغيرها */
function assertMayFill(actor: Actor, input: Input): void {
  const parts: [asked: boolean, permission: Permission, message: string][] = [
    [
      input.manager !== null || input.linkCourier !== null,
      "users.write",
      "إضافة الموظفين ليست من صلاحيتك",
    ],
    [input.newAreas.length > 0, "prices.write", "إضافة المناطق ليست من صلاحيتك"],
    [input.rulesFrom !== null, "work_rules.write", "أرقام عمل الفروع ليست من صلاحيتك"],
  ];
  for (const [asked, permission, message] of parts) {
    if (asked && !can(actor, permission)) throw forbidden(message);
  }
}

/** ما رُفض في جزء من النموذج يظهر على حقله فيه: manager.phone أو routes.2.toBranchId */
async function inPart<T>(part: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const known = error instanceof AppError ? error : fromUniqueViolation(error);
    if (!known?.fields) throw error;
    const fields = Object.entries(known.fields).map(([name, said]) => [`${part}.${name}`, said]);
    // الخطأ نفسه لا نسخة منه: رقم في فريق تاجر يُعرف بنوعه، فيصل طلبه إلى الإدارة
    throw Object.assign(known, { fields: Object.fromEntries(fields) });
  }
}

export const openBranch = (
  db: Db,
  actor: Actor,
  input: Input,
  meta: RequestMeta,
): Promise<BranchOpened> => {
  assertMayFill(actor, input);
  return askOnClash(db, () =>
    db.asActor(actor, async (tx) => {
      const branch = await addBranch(tx, actor, input, meta);
      const people = await addPeople(new UsersService(db), tx, actor, branch.id, input, meta);
      await addRoutes(tx, actor, branch.id, input, people.linkCourier?.user.id ?? null, meta);
      for (const [index, area] of input.newAreas.entries()) {
        await inPart(`newAreas.${index}`, () =>
          addArea(tx, actor, { ...area, branchId: branch.id }, meta),
        );
      }
      if (input.areasAtOpening.length > 0) {
        // تُختار كلها وهو لم يبدأ. إن بدأ من يومه انتقلت إليه في المعاملة نفسها
        await chooseAreas(
          tx,
          actor,
          { ...branch, stage: "not_started" },
          input.areasAtOpening,
          meta,
        );
        if (branch.stage !== "not_started") {
          await takeAreas(tx, actor, { ...branch, areasAtOpening: input.areasAtOpening }, meta);
        }
      }
      if (input.rulesFrom !== null) {
        await copyRules(tx, actor, { from: input.rulesFrom, to: branch }, meta);
      }
      const accounts = [people.manager, people.linkCourier].flatMap((account) =>
        account
          ? {
              fullName: account.user.fullName,
              phone: account.user.phone,
              temporaryPassword: account.temporaryPassword,
            }
          : [],
      );
      return { id: branch.id, accounts };
    }),
  );
};

async function addBranch(tx: Tx, actor: Actor, input: Input, meta: RequestMeta) {
  const { manager, linkCourier, routes, areasAtOpening, newAreas, rulesFrom, ...data } = input;
  await assertRegionOpen(tx, data.regionId);
  const region = await regionName(tx, data.regionId);
  const row = onlyRow(await tx.insert(branches).values(data).returning());
  await startOwnership(tx, row.id);
  await writeAudit(tx, meta, {
    actor,
    action: "branch.created",
    entity: { id: row.id, label: row.name },
    branchId: row.id,
    after: describeBranch(row, region),
  });
  return row;
}

async function addPeople(
  users: UsersService,
  tx: Tx,
  actor: Actor,
  branchId: number,
  { manager, linkCourier }: Input,
  meta: RequestMeta,
): Promise<{ manager: UserWithPassword | null; linkCourier: UserWithPassword | null }> {
  const add = (part: string, role: string, person: Input["manager"]) =>
    person &&
    inPart(part, () => {
      const place = { scope: "branch", branchId, regionId: null, stationId: null } as const;
      return users.createIn(tx, actor, { ...person, role, ...place }, meta);
    });
  return {
    manager: await add("manager", "branch_manager", manager),
    linkCourier: await add("linkCourier", "courier", linkCourier),
  };
}

async function addRoutes(
  tx: Tx,
  actor: Actor,
  newBranchId: number,
  { routes }: Input,
  courierId: string | null,
  meta: RequestMeta,
): Promise<void> {
  for (const [index, { branchId: other, ...route }] of routes.entries()) {
    await inPart(`routes.${index}`, async () => {
      const ends = { fromBranchId: newBranchId, toBranchId: other };
      const driverId = route.carriedBy === "courier" ? courierId : null;
      await addRoute(tx, actor, { ...route, ...ends, driverId }, meta);
      if (!route.bothWays) return;
      // مندوب الرجوع من موظفي الفرع الآخر، ويُختار من صفحة المسارات
      const back = { fromBranchId: other, toBranchId: newBranchId, driverId: null };
      await addRoute(tx, actor, { ...route, ...back }, meta);
    });
  }
}
