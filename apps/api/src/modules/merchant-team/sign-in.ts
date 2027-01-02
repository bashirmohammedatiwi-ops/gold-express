/** جلسة جديدة على جهاز نعرفه أو على جهاز جديد، ومن صاحب حساب */
import { and, eq, isNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantMembers } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import type { Person } from "./app-codes.ts";
import { addMemberDevice, openMemberSession } from "./member-sessions.ts";

export interface SignedIn {
  token: string;
  device: string | null;
}

export const onDevice = async (tx: Tx, person: Person, device: string): Promise<SignedIn> => ({
  token: await openMemberSession(tx, person, device),
  device: null,
});
export async function onNewDevice(
  tx: Tx,
  person: Pick<Person, "id" | "phone">,
  meta: RequestMeta,
): Promise<SignedIn> {
  const device = await addMemberDevice(tx, person.id, meta);
  return { token: await openMemberSession(tx, person, device.id), device: device.token };
}

export const ownsAccount = async (tx: Tx, phone: string): Promise<boolean> =>
  (await tx.$count(
    merchantMembers,
    and(
      eq(merchantMembers.phone, phone),
      eq(merchantMembers.job, "owner"),
      isNull(merchantMembers.stoppedAt),
    ),
  )) > 0;
