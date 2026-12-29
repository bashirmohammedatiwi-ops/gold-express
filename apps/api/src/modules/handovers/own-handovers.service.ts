/** ما يسلّمه فريق التاجر ويستلمه، من تطبيقه */
import {
  counted,
  HANDOVER_KINDS,
  type HandoverRow,
  OBJECTION_HOURS,
  type OwnHandover,
  type OwnHandoverAnswer,
  type OwnHandoverFlaw,
  type OwnHandoverList,
  type OwnHandoverWork,
  type ownHandoverListQuery,
} from "@dahab/shared";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { handovers, shipments } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { IS_OPEN, shipmentsOfMember } from "../../lib/scope.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { countAgain, finish } from "./handover-file.ts";
import type { HandoverFile } from "./handover-items.ts";
import { ownHandover, ownItemsOf, ownRow, readHandovers } from "./handover-view.ts";
import { objectTo } from "./objections.ts";
import { placesOf, worksAtAll } from "./own-places.ts";
import { packingOf } from "./pickup-checks.service.ts";
import { openPickupsOf, pickupPlaces } from "./pickup-places.ts";

/** أكثر ما ينتظره فريق واحد. متاجر أكثر منها لا تُعرض دفعة واحدة على هاتف */
const MOST = 200;
/** ما لم نرسله إليه بعد لا يراه: عدّ المندوب قبل أن ينهيه، وراجع لم يخرج */
const REACHED_HIM = inArray(handovers.status, ["confirming", "done"]);

/** رواجع أُكدت باسم كُتب، ولم تنته مدة الاعتراض عليها */
const MAY_OBJECT = and(
  eq(handovers.kind, "return"),
  eq(handovers.status, "done"),
  isNull(handovers.confirmedByMember),
  sql`${handovers.endedAt} > now() - make_interval(hours => ${OBJECTION_HOURS})`,
);

type Wanted = z.output<typeof ownHandoverListQuery> & { storeId?: number; id?: number };

export class OwnHandoversService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  work(member: Member): Promise<OwnHandoverWork> {
    return this.#db.asMember(member, async (tx) => {
      if (!worksAtAll(member)) {
        return { places: [], confirms: [], packing: [], toCheck: [], returning: 0 };
      }
      const confirming = and(placesOf(member, handovers), eq(handovers.status, "confirming"));
      return {
        places: await pickupPlaces(tx, member, await openPickupsOf(tx, member)),
        confirms: (await readHandovers(tx, confirming, MOST)).map(ownRow),
        packing: await packingOf(tx, member),
        toCheck: (await readHandovers(tx, and(placesOf(member, handovers), MAY_OBJECT), MOST)).map(
          ownRow,
        ),
        returning: await tx.$count(
          shipments,
          and(shipmentsOfMember(member), IS_OPEN, eq(shipments.direction, "return")),
        ),
      };
    });
  }

  async list(
    member: Member,
    query: z.output<typeof ownHandoverListQuery>,
    size = PAGE,
  ): Promise<OwnHandoverList> {
    const { items, nextCursor } = await this.rows(member, query, size);
    return { items: items.map(ownRow), nextCursor };
  }

  /** ما وصله من كشوف، الأحدث أولاً. storeId لنظامه الذي يعرف متاجره بأرقامها */
  rows(
    member: Member,
    { kind, cursor, storeId, id }: Wanted,
    size: number,
  ): Promise<{ items: HandoverRow[]; nextCursor: number | null }> {
    const where = and(
      placesOf(member, handovers),
      REACHED_HIM,
      kind && eq(handovers.kind, kind),
      storeId === undefined ? undefined : eq(handovers.storeId, storeId),
      id === undefined ? undefined : eq(handovers.id, id),
      cursor === undefined ? undefined : lt(handovers.id, cursor),
    );
    return this.#db.asMember(member, async (tx) =>
      pageOf(await readHandovers(tx, where, size + 1), (row) => row.id, size),
    );
  }

  get(member: Member, id: number): Promise<OwnHandover> {
    return this.#db.asMember(member, (tx) => read(tx, member, id));
  }

  answer(
    member: Member,
    id: number,
    { agrees, count, flaws }: OwnHandoverAnswer,
    meta: RequestMeta,
  ): Promise<OwnHandover> {
    return this.#db.asMember(member, async (tx) => {
      const file = await lockOwnFile(tx, member, id);
      if (!agrees) {
        if (file.kind === "return") {
          throw new AppError(409, "mark_missing", "اضغط على التي لم تستلمها، ثم أكد الباقي");
        }
        await countAgain(tx, file, `قال ${member.fullName} إن العدد ليس ${count}`);
        await log(tx, meta, member, "handover.differs", file, count);
        return ownView(tx, member, id);
      }
      const items = await ownItemsOf(tx, id);
      if (items.length !== count) {
        throw new AppError(409, "count_changed", `صار العدد ${items.length}. راجعه قبل أن تؤكد`);
      }
      const inFile = new Set(items.map(({ number }) => number));
      if (flaws.some(({ number }) => !inFile.has(number))) {
        throw invalidField("flaws", "إحدى الشحنات ليست في هذا الكشف");
      }
      if (file.kind === "pickup" && flaws.length > 0) {
        throw invalidField("flaws", "الملاحظات على الراجع وحده");
      }
      const counter = { memberId: member.id, name: member.fullName };
      if (await finish(tx, this.#operations, file, counter, flaws)) {
        const received = count - flaws.filter(({ flaw }) => flaw === "not_received").length;
        await log(tx, meta, member, "handover.confirmed", file, received);
      }
      return ownView(tx, member, id);
    });
  }

  /** راجع قال موظفنا إنه سلّمه، وصاحبه يقول غير ذلك */
  object(member: Member, id: number, said: OwnHandoverFlaw, meta: RequestMeta) {
    return this.#db.asMember(member, async (tx) => {
      const file = await lockOwn(tx, member, id);
      await objectTo(tx, file, said, member.fullName);
      await log(tx, meta, member, "handover.objected", file, 1);
      return ownView(tx, member, id);
    });
  }
}

/** بعد «العدد مختلف» يعود الكشف إلى المندوب، ويبقى جوابه أمام من أجاب */
async function ownView(tx: Tx, member: Member, id: number): Promise<OwnHandover> {
  const [row] = await readHandovers(tx, and(eq(handovers.id, id), placesOf(member, handovers)), 1);
  if (!row) throw notFound("كشف العد");
  return ownHandover(tx, row);
}
async function read(tx: Tx, member: Member, id: number): Promise<OwnHandover> {
  const view = await ownView(tx, member, id);
  if (view.status === "cancelled") throw notFound("كشف العد");
  return view.status === "counting" ? { ...view, items: [], count: 0, left: [] } : view;
}

async function lockOwn(tx: Tx, member: Member, id: number): Promise<HandoverFile> {
  const [file] = await elevated(tx, () =>
    tx
      .select()
      .from(handovers)
      .where(and(eq(handovers.id, id), placesOf(member, handovers)))
      .for("update"),
  );
  if (!file) throw notFound("كشف العد");
  return file;
}
async function lockOwnFile(tx: Tx, member: Member, id: number): Promise<HandoverFile> {
  const file = await lockOwn(tx, member, id);
  if (file.status === "done") {
    throw new AppError(409, "already_answered", `أكده ${file.confirmedByName}`);
  }
  if (file.status !== "confirming") {
    throw new AppError(409, "counting_again", "المندوب يعيد العد. انتظر حتى يرسله");
  }
  return file;
}

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action: "handover.confirmed" | "handover.differs" | "handover.objected",
  { id, kind }: HandoverFile,
  count: number,
) =>
  writeAudit(tx, meta, {
    ...{ actor: null, member, action },
    ...{ merchantId: member.merchantId, branchId: member.branchId },
    entity: { id, label: `${HANDOVER_KINDS[kind]}، ${counted(count, "shipment")}` },
  });
