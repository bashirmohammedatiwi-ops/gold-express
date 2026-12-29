/** ملف الشركة كما يظهر لمن يفتحه: ما يراه منه حسب عمله */
import {
  type CarrierFile,
  type CarrierMoney,
  type CarrierNeed,
  type CarrierRow,
  type CarrierState,
  can,
  carrierExposure,
  carrierNet,
} from "@dahab/shared";
import { and, asc, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import {
  carrierChecks,
  carrierDifferences,
  carrierPrices,
  carrierStatuses,
  carrierUsers,
  merchants,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { countsOf, performanceOf } from "./carrier-figures.ts";
import { type CarrierRecord, carrierOf } from "./carrier-file.ts";
import { moneyOf, onTheWayOf } from "./carrier-money.ts";
import { charges, decides, manages, reconciles, seesMoney, settles } from "./carrier-rights.ts";
import { countRefused } from "./carrier-statuses.ts";
import { listOf, questionsOf } from "./reconciliation/reconciliation-view.ts";

export const pricesOf = (tx: Tx, id: number) =>
  elevated(tx, () =>
    tx
      .select({
        governorate: carrierPrices.governorate,
        centerFee: carrierPrices.centerFee,
        edgeFee: carrierPrices.edgeFee,
        returnFee: carrierPrices.returnFee,
        isRouted: carrierPrices.isRouted,
      })
      .from(carrierPrices)
      .where(eq(carrierPrices.carrierId, id))
      .orderBy(asc(carrierPrices.governorate)),
  );

export async function needsOf(tx: Tx, carrier: CarrierRecord): Promise<CarrierNeed[]> {
  const { merchantId: id, link } = carrier;
  const isKnown = and(eq(carrierStatuses.carrierId, id), isNotNull(carrierStatuses.meaning));
  const missing: Record<CarrierNeed, boolean> = {
    prices:
      (await elevated(tx, () => tx.$count(carrierPrices, eq(carrierPrices.carrierId, id)))) === 0,
    ceiling: carrier.debtCeiling === null,
    link: link === "api" && !(carrier.system && carrier.baseUrl && carrier.secret),
    statuses: link !== "manual" && (await tx.$count(carrierStatuses, isKnown)) === 0,
  };
  return (Object.keys(missing) as CarrierNeed[]).filter((need) => missing[need]);
}

function stateOf(carrier: CarrierRecord, exposure: number): CarrierState {
  if (carrier.startedAt === null) return "setup";
  if (carrier.stoppedAt !== null) return "stopped";
  return exposure >= (carrier.debtCeiling ?? 0) ? "full" : "working";
}

export async function rowsOf(
  tx: Tx,
  actor: Actor,
  records: CarrierRecord[],
): Promise<CarrierRow[]> {
  const accounts = await accountsOf(tx, actor, records);
  return accounts.map(({ row }) => row);
}

interface Account {
  row: CarrierRow;
  money: CarrierMoney;
  onTheWay: number;
}

async function accountsOf(tx: Tx, actor: Actor, records: CarrierRecord[]): Promise<Account[]> {
  const ids = records.map(({ merchantId }) => merchantId);
  const counts = await countsOf(tx, ids);
  const allMoney = await moneyOf(tx, ids);
  const allOnTheWay = await onTheWayOf(tx, ids);
  const isOffice = seesMoney(actor);
  return records.map((carrier) => {
    const id = carrier.merchantId;
    const money = allMoney.get(id) as CarrierMoney;
    const onTheWay = allOnTheWay.get(id) ?? 0;
    const exposure = carrierExposure(money.theyOwe + money.disputed, onTheWay);
    const row: CarrierRow = {
      ...{ id, name: carrier.name, link: carrier.link, linkError: carrier.linkError },
      ...counts(id),
      state: stateOf(carrier, exposure),
      net: isOffice ? carrierNet(money) : null,
      exposure: isOffice ? exposure : null,
      debtCeiling: isOffice ? carrier.debtCeiling : null,
    };
    return { row, money, onTheWay };
  });
}

/** يومه لمن يفتح الملف، وعدد ما تطابق للإدارة، والفروق تصفيها القاعدة لكل فرع */
async function lastCheckOf(tx: Tx, actor: Actor, carrierId: number): Promise<CarrierFile["check"]> {
  const [check] = await elevated(tx, () =>
    tx
      .select({ day: carrierChecks.day, matched: carrierChecks.matched })
      .from(carrierChecks)
      .where(eq(carrierChecks.carrierId, carrierId))
      .orderBy(desc(carrierChecks.day))
      .limit(1),
  );
  if (!check) return null;
  const { number, theirNumber, ours, theirs } = carrierDifferences;
  const differences = await tx
    .select({ number, theirNumber, ours, theirs })
    .from(carrierDifferences)
    .where(
      and(
        eq(carrierDifferences.carrierId, carrierId),
        eq(carrierDifferences.day, check.day),
        inBranches(actor, carrierDifferences.branchId),
      ),
    )
    .orderBy(carrierDifferences.parcelId);
  return {
    day: check.day,
    matched: actor.scope === "company" ? check.matched : null,
    differences,
  };
}

const reconcilingOf = (tx: Tx, id: number): Promise<CarrierFile["reconciling"]> =>
  elevated(tx, async () => {
    const [last] = (await listOf(tx, id, undefined, 1)).items;
    return {
      last: last ? { id: last.id, from: last.from, to: last.to, waiting: last.waiting } : null,
      answered: (await questionsOf(tx, id)).answered,
    };
  });

/** دخل أو دعوته تعمل، ولم يُوقف */
const portalUsersOf = (tx: Tx, id: number): Promise<number> =>
  elevated(tx, () =>
    tx.$count(carrierUsers, and(eq(carrierUsers.carrierId, id), isNull(carrierUsers.stoppedAt))),
  );

export async function fileOf(tx: Tx, actor: Actor, id: number): Promise<CarrierFile> {
  const carrier = await carrierOf(tx, id);
  const [mine] = await accountsOf(tx, actor, [carrier]);
  if (!mine) throw new Error(`carrier ${id} has no row`);
  const isOffice = seesMoney(actor);
  const [account] = await elevated(tx, () =>
    tx
      .select({ phone: merchants.phone, branchName: branchNameOf(merchants.branchId) })
      .from(merchants)
      .where(eq(merchants.id, id)),
  );
  return {
    ...mine.row,
    phone: account?.phone ?? "",
    branchName: account?.branchName ?? "",
    system: carrier.system,
    baseUrl: manages(actor) ? carrier.baseUrl : null,
    hasSecret: carrier.secret !== null,
    heardAt: carrier.heardAt?.toISOString() ?? null,
    startedAt: carrier.startedAt?.toISOString() ?? null,
    stoppedAt: carrier.stoppedAt?.toISOString() ?? null,
    needs: await needsOf(tx, carrier),
    prices: isOffice ? await pricesOf(tx, id) : [],
    refusedUpdates: await countRefused(tx, id),
    money: isOffice ? mine.money : null,
    onTheWay: isOffice ? mine.onTheWay : null,
    performance: await performanceOf(tx, id),
    check: await lastCheckOf(tx, actor, id),
    reconciling: isOffice ? await reconcilingOf(tx, id) : null,
    portalUsers: await portalUsersOf(tx, id),
    can: {
      manage: manages(actor),
      follow: can(actor, "shipments.follow_up"),
      settle: settles(actor),
      decide: decides(actor),
      charge: charges(actor),
      reconcile: reconciles(actor),
    },
  };
}
