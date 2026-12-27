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
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { carrierChecks, carrierPrices, carrierStatuses, merchants } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { countsOf, performanceOf } from "./carrier-figures.ts";
import { type CarrierRecord, carrierOf } from "./carrier-file.ts";
import { moneyOf, onTheWayOf } from "./carrier-money.ts";
import { charges, decides, manages, seesMoney, settles } from "./carrier-rights.ts";
import { countRefused } from "./carrier-statuses.ts";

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
  const ids = records.map(({ merchantId }) => merchantId);
  const counts = await countsOf(tx, ids);
  const money = await moneyOf(tx, ids);
  const onTheWay = await onTheWayOf(tx, ids);
  const isOffice = seesMoney(actor);
  return records.map((carrier) => {
    const id = carrier.merchantId;
    const account = money.get(id) as CarrierMoney;
    const exposure = carrierExposure(account.theyOwe + account.disputed, onTheWay.get(id) ?? 0);
    return {
      ...{ id, name: carrier.name, link: carrier.link, linkError: carrier.linkError },
      ...counts(id),
      state: stateOf(carrier, exposure),
      net: isOffice ? carrierNet(account) : null,
      exposure: isOffice ? exposure : null,
      debtCeiling: isOffice ? carrier.debtCeiling : null,
    };
  });
}

export async function fileOf(tx: Tx, actor: Actor, id: number): Promise<CarrierFile> {
  const carrier = await carrierOf(tx, id);
  const [row] = await rowsOf(tx, actor, [carrier]);
  if (!row) throw new Error(`carrier ${id} has no row`);
  const isOffice = seesMoney(actor);
  const [account] = await elevated(tx, () =>
    tx
      .select({ phone: merchants.phone, branchName: branchNameOf(merchants.branchId) })
      .from(merchants)
      .where(eq(merchants.id, id)),
  );
  const [check] = await tx
    .select()
    .from(carrierChecks)
    .where(eq(carrierChecks.carrierId, id))
    .orderBy(desc(carrierChecks.day))
    .limit(1);
  return {
    ...row,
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
    money: isOffice ? ((await moneyOf(tx, [id])).get(id) ?? null) : null,
    onTheWay: isOffice ? ((await onTheWayOf(tx, [id])).get(id) ?? 0) : null,
    performance: await performanceOf(tx, id),
    check: check
      ? { day: check.day, matched: check.matched, differences: check.differences }
      : null,
    can: {
      manage: manages(actor),
      follow: can(actor, "shipments.follow_up"),
      settle: settles(actor),
      decide: decides(actor),
      charge: charges(actor),
    },
  };
}
