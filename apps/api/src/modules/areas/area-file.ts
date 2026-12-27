/** المناطق من ملف: الموجودة تُعدَّل بقواعد تعديلها، والجديدة تُضاف */
import { placeKey, type SetupFields, type setupFileQuery } from "@dahab/shared";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { invalidField } from "../../lib/errors.ts";
import type { Applied, SetupFiles } from "../../lib/tables/setup-file.ts";
import { branchesByName } from "../organization/branch-names.ts";
import type { ZoneFees } from "../prices/price-notice.ts";
import { addArea, changeArea } from "./areas.service.ts";

type Row = SetupFields["areas"];
const keyOf = ({ governorate, name }: Pick<Row, "governorate" | "name">) =>
  `${governorate} ${placeKey(name)}`;

export function receiveAreas(
  files: SetupFiles,
  actor: Actor,
  { bytes, save }: { bytes: Buffer } & z.output<typeof setupFileQuery>,
  meta: RequestMeta,
) {
  const prepare = async (tx: Tx) => {
    const known = new Map((await tx.select().from(areas)).map((area) => [keyOf(area), area]));
    const branchNamed = await branchesByName(tx);
    const fees: ZoneFees = new Map();
    return async (inner: Tx, { branch, isActive, ...row }: Row): Promise<Applied> => {
      const input = { ...row, branchId: branchNamed.of(branch) };
      const area = known.get(keyOf(row));
      if (area) {
        // يبقى اسمها كما هو عندنا، فقد يكون في الملف بهمزة أو بدونها
        const next = { ...input, name: area.name, isActive: isActive ?? area.isActive };
        const isChanged = await changeArea(inner, actor, area.id, next, meta, fees);
        return { did: isChanged ? "changed" : "same" };
      }
      if (isActive === false) throw invalidField("isActive", "منطقة جديدة ومتوقفة. احذف سطرها");
      await addArea(inner, actor, input, meta);
      return { did: "added" };
    };
  };
  return files.receive(actor, { kind: "areas", bytes, save, keyOf, prepare });
}
