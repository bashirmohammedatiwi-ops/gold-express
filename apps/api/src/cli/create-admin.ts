/** ينشئ أول حساب للإدارة العامة: pnpm admin:create "الاسم الكامل" 07701234567 */
import { normalizeIraqiMobile } from "@dahab/shared";
import { Db, onlyRow } from "../db/client.ts";
import { users } from "../db/schema/index.ts";
import { writeAudit } from "../lib/audit.ts";
import { hashPassword, temporaryPassword } from "../lib/crypto.ts";
import { employerAt } from "../lib/parties.ts";
import { createSecrets } from "../modules/auth/secrets.ts";
import { requireEnv } from "./env.ts";

const fullName = process.argv[2]?.trim();
const phone = normalizeIraqiMobile(process.argv[3] ?? "");
if (!fullName || !phone) throw new Error('usage: admin:create "full name" 07XXXXXXXXX');

const db = new Db(requireEnv("DATABASE_URL"));
const password = temporaryPassword();
const passwordHash = await hashPassword(password);
await db.asSystem(async (tx) => {
  const row = onlyRow(
    await tx
      .insert(users)
      .values({
        fullName,
        phone,
        role: "hq_admin",
        scope: "company",
        employerId: await employerAt(tx, null),
      })
      .returning({ id: users.id }),
  );
  await createSecrets(tx, { userId: row.id, passwordHash });
  await writeAudit(
    tx,
    { ip: "server", userAgent: null },
    {
      actor: null,
      action: "user.created",
      entity: { id: row.id, label: fullName },
    },
  );
});
await db.close();
console.log(`phone: ${phone}\ntemporary password (shown once): ${password}`);
