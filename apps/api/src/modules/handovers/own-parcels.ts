/** الطرد كما يعدّه موظف التاجر بكاميرته */
import { normalizeCode, type OwnParcel } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { sameStore, shipmentsOfMember } from "../../lib/scope.ts";
import { assertAt } from "./own-places.ts";

export const PARCEL = {
  number: shipments.number,
  reference: shipments.reference,
  oldNumber: shipments.oldNumber,
  recipientName: shipments.recipientName,
  areaName: areas.name,
  pieces: shipments.pieces,
};
type Row = Omit<OwnParcel, "codes"> & { reference: string | null; oldNumber: string | null };

export const parcelOf = ({ reference, oldNumber, ...parcel }: Row): OwnParcel => ({
  ...parcel,
  codes: [parcel.number, oldNumber, reference].flatMap((code) =>
    code === null ? [] : normalizeCode(code),
  ),
});

/** أكثر ما يُعدّ دفعة واحدة على هاتف */
const MOST = 1000;

/** ما جُهز في متجر ولم نستلمه */
export function readyParcels(db: Db, member: Member, storeId: number | null): Promise<OwnParcel[]> {
  assertAt(member, storeId);
  return db.asMember(member, async (tx) => {
    const rows = await tx
      .select(PARCEL)
      .from(shipments)
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(
        and(
          shipmentsOfMember(member),
          eq(shipments.status, "new"),
          sameStore(shipments.storeId, storeId),
        ),
      )
      .orderBy(asc(shipments.id))
      .limit(MOST);
    return rows.map(parcelOf);
  });
}
